import { describe, expect, it } from "vitest";
import { CaiAuthorizationState } from "@/domain/sar/cai-authorization";
import {
  assertValidCreditNote,
  assertValidDebitNote,
  computePeriodTaxSummary,
  getCreditableBalanceCents,
  OriginInvoiceReference,
  validateCreditNote,
  validateDebitNote,
} from "@/domain/sar/credit-debit-notes";
import { DomainError } from "@/domain/sar/errors";

const ORIGIN_INVOICE: OriginInvoiceReference = {
  id: "inv-1",
  documentNumber: "000-001-01-00000010",
  cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
  issueDate: "2026-10-10",
  status: "EMITIDA",
  totalCents: 115_000, // L 1,150.00
  customerName: "Comercial Atlántida",
  customerRtn: "08011999123456",
};

const CAI_NC: CaiAuthorizationState = {
  id: "cai-07",
  cai: "29BC35-FE2000-2E87F1-743E19-25BDBG-8C",
  establishment: "000",
  emissionPoint: "001",
  documentTypeCode: "07",
  rangeStart: 1,
  rangeEnd: 500,
  nextCorrelative: 1,
  expirationDate: "2026-12-31",
  isActive: true,
};

const CAI_ND: CaiAuthorizationState = {
  id: "cai-08",
  cai: "39CD45-AF3000-3F98A2-854F20-36CECH-7B",
  establishment: "000",
  emissionPoint: "001",
  documentTypeCode: "08",
  rangeStart: 1,
  rangeEnd: 500,
  nextCorrelative: 1,
  expirationDate: "2026-12-31",
  isActive: true,
};

describe("credit-debit-notes (notas de crédito 07, notas de débito 08 y efecto fiscal)", () => {
  it("permite nota de crédito parcial y total y controla saldo acreditable tras varias notas", () => {
    expect(getCreditableBalanceCents(115_000, 0)).toBe(115_000);
    expect(getCreditableBalanceCents(115_000, 50_000)).toBe(65_000);

    // Nota parcial 1: L 500.00
    expect(() =>
      assertValidCreditNote({
        originInvoice: ORIGIN_INVOICE,
        existingCreditNotesTotalCents: 0,
        noteTotalCents: 50_000,
        reason: "Devolución parcial de mercadería",
        emissionDate: "2026-10-12",
        caiAuthorization: CAI_NC,
      }),
    ).not.toThrow();

    // Nota parcial 2 que completa el saldo restante: L 650.00
    expect(() =>
      assertValidCreditNote({
        originInvoice: ORIGIN_INVOICE,
        existingCreditNotesTotalCents: 50_000,
        noteTotalCents: 65_000,
        reason: "Descuento posterior por volumen",
        emissionDate: "2026-10-13",
        caiAuthorization: CAI_NC,
      }),
    ).not.toThrow();

    // Nota que excede el saldo acreditable -> INVÁLIDO
    const over = validateCreditNote({
      originInvoice: ORIGIN_INVOICE,
      existingCreditNotesTotalCents: 50_000,
      noteTotalCents: 65_001,
      reason: "Exceso",
      emissionDate: "2026-10-13",
      caiAuthorization: CAI_NC,
    });
    expect(over.valid).toBe(false);
    expect(over.issues.some((i) => i.code === "NOTE_EXCEEDS_CREDITABLE_BALANCE")).toBe(true);
  });

  it("rechaza notas sobre facturas anuladas, sin motivo o sin referencia completa", () => {
    const onCancelled = validateCreditNote({
      originInvoice: { ...ORIGIN_INVOICE, status: "ANULADA" },
      existingCreditNotesTotalCents: 0,
      noteTotalCents: 10_000,
      reason: "Devolución",
      emissionDate: "2026-10-12",
      caiAuthorization: CAI_NC,
    });
    expect(onCancelled.valid).toBe(false);
    expect(onCancelled.issues.some((i) => i.code === "NOTE_REQUIRES_ISSUED_INVOICE")).toBe(true);

    const missingRef = validateDebitNote({
      originInvoice: { ...ORIGIN_INVOICE, cai: "" },
      noteTotalCents: 10_000,
      reason: "Cargo por flete adicional",
      emissionDate: "2026-10-12",
      caiAuthorization: CAI_ND,
    });
    expect(missingRef.valid).toBe(false);
    expect(missingRef.issues.some((i) => i.code === "NOTE_MISSING_ORIGIN_REFERENCE")).toBe(true);

    expect(() =>
      assertValidDebitNote({
        originInvoice: ORIGIN_INVOICE,
        noteTotalCents: 10_000,
        reason: "",
        emissionDate: "2026-10-12",
        caiAuthorization: CAI_ND,
      }),
    ).toThrow(DomainError);

    expect(() =>
      assertValidDebitNote({
        originInvoice: ORIGIN_INVOICE,
        noteTotalCents: 10_000,
        reason: "Ajuste por diferencia de precio",
        emissionDate: "2026-10-12",
        caiAuthorization: CAI_ND,
      }),
    ).not.toThrow();
  });

  it("calcula el efecto fiscal del período: NC resta, ND suma, facturas anuladas no suman", () => {
    const summary = computePeriodTaxSummary(
      [
        {
          status: "EMITIDA",
          exoneratedAmountCents: 0,
          exemptAmountCents: 10_000,
          zeroRateAmountCents: 0,
          taxableBase15Cents: 100_000,
          taxableBase18Cents: 50_000,
          isv15Cents: 15_000,
          isv18Cents: 9_000,
          totalCents: 184_000,
        },
        {
          status: "ANULADA",
          exoneratedAmountCents: 0,
          exemptAmountCents: 0,
          zeroRateAmountCents: 0,
          taxableBase15Cents: 50_000,
          taxableBase18Cents: 0,
          isv15Cents: 7_500,
          isv18Cents: 0,
          totalCents: 57_500,
        },
      ],
      [
        {
          status: "EMITIDA",
          exoneratedAmountCents: 0,
          exemptAmountCents: 0,
          zeroRateAmountCents: 0,
          taxableBase15Cents: 20_000,
          taxableBase18Cents: 0,
          isv15Cents: 3_000,
          isv18Cents: 0,
          totalCents: 23_000,
        },
      ],
      [
        {
          status: "EMITIDA",
          exoneratedAmountCents: 0,
          exemptAmountCents: 0,
          zeroRateAmountCents: 0,
          taxableBase15Cents: 10_000,
          taxableBase18Cents: 0,
          isv15Cents: 1_500,
          isv18Cents: 0,
          totalCents: 11_500,
        },
      ],
    );

    expect(summary.cancelledInvoicesCount).toBe(1);
    expect(summary.grossInvoicedSalesCents).toBe(184_000);
    expect(summary.creditNotesTotalCents).toBe(23_000);
    expect(summary.debitNotesTotalCents).toBe(11_500);
    expect(summary.netSalesCents).toBe(172_500);
    expect(summary.netTaxableBase15Cents).toBe(90_000);
    expect(summary.isv15DebitCents).toBe(13_500);
    expect(summary.isv18DebitCents).toBe(9_000);
    expect(summary.totalIsvDebitCents).toBe(22_500);
  });
});
