import { assertCanEmitWithCai, CaiAuthorizationState, CaiThresholds } from "./cai-authorization";
import { DomainError, ValidationIssue } from "./errors";
import { addMoney, assertNonNegativeCents, Cents, formatLempiras, subtractMoney } from "./money";

export type FiscalDocumentStatus = "EMITIDA" | "ANULADA";

export interface OriginInvoiceReference {
  id: string;
  documentNumber: string;
  cai: string;
  issueDate: Date | string;
  status: FiscalDocumentStatus;
  totalCents: Cents;
  customerName: string;
  customerRtn?: string | null;
}

export interface CreditNoteValidationInput {
  originInvoice: OriginInvoiceReference;
  existingCreditNotesTotalCents: Cents;
  noteTotalCents: Cents;
  reason: string;
  emissionDate: Date | string;
  caiAuthorization: CaiAuthorizationState | null | undefined;
  caiThresholds?: CaiThresholds;
}

export interface DebitNoteValidationInput {
  originInvoice: OriginInvoiceReference;
  noteTotalCents: Cents;
  reason: string;
  emissionDate: Date | string;
  caiAuthorization: CaiAuthorizationState | null | undefined;
  caiThresholds?: CaiThresholds;
}

export function getCreditableBalanceCents(
  originInvoiceTotalCents: Cents,
  existingCreditNotesTotalCents: Cents,
): Cents {
  assertNonNegativeCents(originInvoiceTotalCents);
  assertNonNegativeCents(existingCreditNotesTotalCents);
  return Math.max(0, subtractMoney(originInvoiceTotalCents, existingCreditNotesTotalCents));
}

function validateOriginReference(
  origin: OriginInvoiceReference,
  issues: ValidationIssue[],
): void {
  if (origin.status !== "EMITIDA") {
    issues.push({
      field: "originInvoiceId",
      code: "NOTE_REQUIRES_ISSUED_INVOICE",
      message:
        "No se pueden emitir notas de crédito o débito sobre una factura que ya fue anulada.",
    });
  }
  if (!origin.cai?.trim() || !origin.documentNumber?.trim() || !origin.issueDate) {
    issues.push({
      field: "originInvoiceId",
      code: "NOTE_MISSING_ORIGIN_REFERENCE",
      message:
        "La nota debe referenciar obligatoriamente el CAI, número correlativo y fecha de emisión del comprobante fiscal de origen.",
    });
  }
}

export function validateCreditNote(input: CreditNoteValidationInput): {
  valid: boolean;
  issues: ValidationIssue[];
  creditableBalanceCents: Cents;
} {
  const issues: ValidationIssue[] = [];
  const creditableBalanceCents = getCreditableBalanceCents(
    input.originInvoice.totalCents,
    input.existingCreditNotesTotalCents,
  );

  validateOriginReference(input.originInvoice, issues);

  if (!input.reason || input.reason.trim().length < 3) {
    issues.push({
      field: "reason",
      code: "NOTE_MISSING_REASON",
      message: "Debe especificar el motivo de la nota de crédito (art. 26, Acuerdo 481-2017).",
    });
  }

  if (input.noteTotalCents <= 0) {
    issues.push({
      field: "totalCents",
      code: "NOTE_INVALID_AMOUNT",
      message: "El monto de la nota de crédito debe ser mayor que cero.",
    });
  } else if (input.noteTotalCents > creditableBalanceCents) {
    issues.push({
      field: "totalCents",
      code: "NOTE_EXCEEDS_CREDITABLE_BALANCE",
      message: `El monto de la nota (${formatLempiras(input.noteTotalCents)}) supera el saldo acreditable disponible de la factura (${formatLempiras(creditableBalanceCents)}).`,
    });
  }

  if (input.caiAuthorization && input.caiAuthorization.documentTypeCode !== "07") {
    issues.push({
      field: "caiAuthorizationId",
      code: "CAI_NOT_FOUND",
      message: "La autorización CAI seleccionada no corresponde a Nota de Crédito (código 07).",
    });
  } else {
    try {
      assertCanEmitWithCai(input.caiAuthorization, input.emissionDate, input.caiThresholds);
    } catch (err) {
      if (err instanceof DomainError) {
        issues.push({
          field: err.field ?? "caiAuthorizationId",
          code: err.code,
          message: err.message,
        });
      } else {
        throw err;
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    creditableBalanceCents,
  };
}

export function assertValidCreditNote(input: CreditNoteValidationInput): void {
  const result = validateCreditNote(input);
  if (!result.valid) {
    const first = result.issues[0]!;
    throw new DomainError(first.code, first.message, {
      field: first.field,
      issues: result.issues,
    });
  }
}

export function validateDebitNote(input: DebitNoteValidationInput): {
  valid: boolean;
  issues: ValidationIssue[];
} {
  const issues: ValidationIssue[] = [];

  validateOriginReference(input.originInvoice, issues);

  if (!input.reason || input.reason.trim().length < 3) {
    issues.push({
      field: "reason",
      code: "NOTE_MISSING_REASON",
      message: "Debe especificar el motivo de la nota de débito (art. 28, Acuerdo 481-2017).",
    });
  }

  if (input.noteTotalCents <= 0) {
    issues.push({
      field: "totalCents",
      code: "NOTE_INVALID_AMOUNT",
      message: "El monto de la nota de débito debe ser mayor que cero.",
    });
  }

  if (input.caiAuthorization && input.caiAuthorization.documentTypeCode !== "08") {
    issues.push({
      field: "caiAuthorizationId",
      code: "CAI_NOT_FOUND",
      message: "La autorización CAI seleccionada no corresponde a Nota de Débito (código 08).",
    });
  } else {
    try {
      assertCanEmitWithCai(input.caiAuthorization, input.emissionDate, input.caiThresholds);
    } catch (err) {
      if (err instanceof DomainError) {
        issues.push({
          field: err.field ?? "caiAuthorizationId",
          code: err.code,
          message: err.message,
        });
      } else {
        throw err;
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function assertValidDebitNote(input: DebitNoteValidationInput): void {
  const result = validateDebitNote(input);
  if (!result.valid) {
    const first = result.issues[0]!;
    throw new DomainError(first.code, first.message, {
      field: first.field,
      issues: result.issues,
    });
  }
}

export interface FiscalPeriodDocumentTotals {
  status: FiscalDocumentStatus;
  exoneratedAmountCents: Cents;
  exemptAmountCents: Cents;
  zeroRateAmountCents: Cents;
  taxableBase15Cents: Cents;
  taxableBase18Cents: Cents;
  isv15Cents: Cents;
  isv18Cents: Cents;
  totalCents: Cents;
}

export interface PeriodTaxSummary {
  grossInvoicedSalesCents: Cents;
  creditNotesTotalCents: Cents;
  debitNotesTotalCents: Cents;
  netSalesCents: Cents;
  netExoneratedCents: Cents;
  netExemptCents: Cents;
  netZeroRateCents: Cents;
  netTaxableBase15Cents: Cents;
  netTaxableBase18Cents: Cents;
  isv15DebitCents: Cents;
  isv18DebitCents: Cents;
  totalIsvDebitCents: Cents;
  cancelledInvoicesCount: number;
}

/**
 * Calcula el efecto fiscal neto del período:
 * - Facturas EMITIDAS suman; ANULADAS no suman.
 * - Notas de crédito EMITIDAS RESTAN de ventas y del débito fiscal por tasa.
 * - Notas de débito EMITIDAS SUMAN a ventas y al débito fiscal por tasa.
 */
export function computePeriodTaxSummary(
  invoices: readonly FiscalPeriodDocumentTotals[],
  creditNotes: readonly FiscalPeriodDocumentTotals[],
  debitNotes: readonly FiscalPeriodDocumentTotals[],
): PeriodTaxSummary {
  let grossInvoicedSalesCents = 0;
  let creditNotesTotalCents = 0;
  let debitNotesTotalCents = 0;
  let netExoneratedCents = 0;
  let netExemptCents = 0;
  let netZeroRateCents = 0;
  let netTaxableBase15Cents = 0;
  let netTaxableBase18Cents = 0;
  let isv15DebitCents = 0;
  let isv18DebitCents = 0;
  let cancelledInvoicesCount = 0;

  for (const inv of invoices) {
    if (inv.status === "ANULADA") {
      cancelledInvoicesCount += 1;
      continue;
    }
    grossInvoicedSalesCents = addMoney(grossInvoicedSalesCents, inv.totalCents);
    netExoneratedCents = addMoney(netExoneratedCents, inv.exoneratedAmountCents);
    netExemptCents = addMoney(netExemptCents, inv.exemptAmountCents);
    netZeroRateCents = addMoney(netZeroRateCents, inv.zeroRateAmountCents);
    netTaxableBase15Cents = addMoney(netTaxableBase15Cents, inv.taxableBase15Cents);
    netTaxableBase18Cents = addMoney(netTaxableBase18Cents, inv.taxableBase18Cents);
    isv15DebitCents = addMoney(isv15DebitCents, inv.isv15Cents);
    isv18DebitCents = addMoney(isv18DebitCents, inv.isv18Cents);
  }

  for (const cn of creditNotes) {
    if (cn.status === "ANULADA") continue;
    creditNotesTotalCents = addMoney(creditNotesTotalCents, cn.totalCents);
    netExoneratedCents = subtractMoney(netExoneratedCents, cn.exoneratedAmountCents);
    netExemptCents = subtractMoney(netExemptCents, cn.exemptAmountCents);
    netZeroRateCents = subtractMoney(netZeroRateCents, cn.zeroRateAmountCents);
    netTaxableBase15Cents = subtractMoney(netTaxableBase15Cents, cn.taxableBase15Cents);
    netTaxableBase18Cents = subtractMoney(netTaxableBase18Cents, cn.taxableBase18Cents);
    isv15DebitCents = subtractMoney(isv15DebitCents, cn.isv15Cents);
    isv18DebitCents = subtractMoney(isv18DebitCents, cn.isv18Cents);
  }

  for (const dn of debitNotes) {
    if (dn.status === "ANULADA") continue;
    debitNotesTotalCents = addMoney(debitNotesTotalCents, dn.totalCents);
    netExoneratedCents = addMoney(netExoneratedCents, dn.exoneratedAmountCents);
    netExemptCents = addMoney(netExemptCents, dn.exemptAmountCents);
    netZeroRateCents = addMoney(netZeroRateCents, dn.zeroRateAmountCents);
    netTaxableBase15Cents = addMoney(netTaxableBase15Cents, dn.taxableBase15Cents);
    netTaxableBase18Cents = addMoney(netTaxableBase18Cents, dn.taxableBase18Cents);
    isv15DebitCents = addMoney(isv15DebitCents, dn.isv15Cents);
    isv18DebitCents = addMoney(isv18DebitCents, dn.isv18Cents);
  }

  const netSalesCents = subtractMoney(
    addMoney(grossInvoicedSalesCents, debitNotesTotalCents),
    creditNotesTotalCents,
  );
  const totalIsvDebitCents = addMoney(isv15DebitCents, isv18DebitCents);

  return {
    grossInvoicedSalesCents,
    creditNotesTotalCents,
    debitNotesTotalCents,
    netSalesCents,
    netExoneratedCents,
    netExemptCents,
    netZeroRateCents,
    netTaxableBase15Cents,
    netTaxableBase18Cents,
    isv15DebitCents,
    isv18DebitCents,
    totalIsvDebitCents,
    cancelledInvoicesCount,
  };
}
