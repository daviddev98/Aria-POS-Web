import { assertCanEmitWithCai, CaiAuthorizationState, CaiThresholds } from "./cai-authorization";
import { assertDocumentTypeAllowedForEmission } from "./document-types";
import { DomainError, ValidationIssue } from "./errors";
import { Cents, formatLempiras } from "./money";
import { isValidRtn } from "./rtn";

export type CustomerFiscalType = "CONSUMIDOR_FINAL" | "OBLIGADO_TRIBUTARIO" | "EXONERADO";

export type CustomerIdType = "DNI" | "PASAPORTE" | "CARNE_RESIDENTE" | "RTN" | "OTRO";

export interface FiscalRulesConfig {
  /**
   * Umbral sobre el cual una venta a consumidor final exige nombre y documento de identificación.
   * Acuerdo 481-2017 art. 11: cuando EXCEDA L 10,000.00 (estrictamente mayor que 1,000,000 centavos).
   * Configurable en caso de que el SAR lo modifique por acuerdo.
   */
  consumerFinalThresholdCents: Cents;
  caiThresholds?: CaiThresholds;
}

export const DEFAULT_FISCAL_RULES_CONFIG: Readonly<FiscalRulesConfig> = {
  consumerFinalThresholdCents: 1_000_000, // L 10,000.00
};

export interface InvoicePreEmissionInput {
  documentTypeCode: string;
  emissionDate: Date | string;
  caiAuthorization: CaiAuthorizationState | null | undefined;
  lineCount: number;
  totalCents: Cents;
  exoneratedAmountCents: Cents;
  customerType: CustomerFiscalType;
  customerName?: string | null;
  customerRtn?: string | null;
  customerIdType?: CustomerIdType | string | null;
  customerIdNumber?: string | null;
  exemptPurchaseOrderNumber?: string | null;
  exoneratedRegistryCertificate?: string | null;
  sagRegistryNumber?: string | null;
  currency?: string;
  exchangeRate?: number | null;
}

export interface PreEmissionValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

function isNonEmpty(value?: string | null): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Ejecuta todas las validaciones regulatorias previas a emitir una factura (Acuerdo 481-2017 y 739-2026).
 * Devuelve todos los errores encontrados junto con el campo afectado para mostrarlos en la UI.
 */
export function validateInvoicePreEmission(
  input: InvoicePreEmissionInput,
  config: FiscalRulesConfig = DEFAULT_FISCAL_RULES_CONFIG,
): PreEmissionValidationResult {
  const issues: ValidationIssue[] = [];

  // 1. Tipo de documento (bloquea 04 y 06 por Acuerdo 739-2026)
  try {
    assertDocumentTypeAllowedForEmission(input.documentTypeCode, "documentTypeCode");
  } catch (err) {
    if (err instanceof DomainError) {
      issues.push({
        field: err.field ?? "documentTypeCode",
        code: err.code,
        message: err.message,
      });
    } else {
      throw err;
    }
  }

  // 2. Líneas mínimas
  if (input.lineCount <= 0) {
    issues.push({
      field: "lines",
      code: "EMPTY_INVOICE_LINES",
      message: "Debe agregar al menos un producto o servicio para emitir la factura.",
    });
  }

  // 3. Validación de CAI, fecha límite y rango disponible
  try {
    assertCanEmitWithCai(input.caiAuthorization, input.emissionDate, config.caiThresholds);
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

  // 4. Reglas por tipo de cliente
  if (input.customerType === "OBLIGADO_TRIBUTARIO") {
    if (!isNonEmpty(input.customerName)) {
      issues.push({
        field: "customerName",
        code: "MISSING_CUSTOMER_NAME",
        message:
          "El nombre o razón social del cliente es obligatorio para ventas a obligados tributarios.",
      });
    }
    if (!isNonEmpty(input.customerRtn)) {
      issues.push({
        field: "customerRtn",
        code: "MISSING_CUSTOMER_RTN",
        message:
          "El RTN del cliente (14 dígitos) es obligatorio cuando se sustenta crédito fiscal, costos o gastos.",
      });
    } else if (!isValidRtn(input.customerRtn!)) {
      issues.push({
        field: "customerRtn",
        code: "INVALID_RTN",
        message: "El RTN del cliente debe tener exactamente 14 dígitos numéricos.",
      });
    }
  }

  if (input.customerType === "CONSUMIDOR_FINAL") {
    // Regla de L 10,000.00 (Acuerdo 481-2017, art. 11): estrictamente MAYOR QUE el umbral.
    if (input.totalCents > config.consumerFinalThresholdCents) {
      const normalizedName = (input.customerName ?? "").trim();
      const hasRealName =
        normalizedName.length > 0 && normalizedName.toUpperCase() !== "CONSUMIDOR FINAL";

      if (!hasRealName) {
        issues.push({
          field: "customerName",
          code: "CONSUMER_FINAL_THRESHOLD_EXCEEDED",
          message: `Las ventas a consumidor final que exceden ${formatLempiras(config.consumerFinalThresholdCents)} requieren nombres y apellidos del cliente.`,
        });
      }
      if (!isNonEmpty(input.customerIdType)) {
        issues.push({
          field: "customerIdType",
          code: "CONSUMER_FINAL_THRESHOLD_EXCEEDED",
          message: `Debe indicar el tipo de documento de identificación del cliente cuando el total excede ${formatLempiras(config.consumerFinalThresholdCents)}.`,
        });
      }
      if (!isNonEmpty(input.customerIdNumber)) {
        issues.push({
          field: "customerIdNumber",
          code: "CONSUMER_FINAL_THRESHOLD_EXCEEDED",
          message: `Debe consignar el número de documento de identificación del cliente cuando el total excede ${formatLempiras(config.consumerFinalThresholdCents)}.`,
        });
      }
    }
  }

  if (input.customerType === "EXONERADO") {
    if (!isNonEmpty(input.customerName)) {
      issues.push({
        field: "customerName",
        code: "MISSING_CUSTOMER_NAME",
        message: "Debe indicar el nombre o razón social del adquirente exonerado.",
      });
    }
    if (isNonEmpty(input.customerRtn) && !isValidRtn(input.customerRtn!)) {
      issues.push({
        field: "customerRtn",
        code: "INVALID_RTN",
        message: "El RTN del cliente exonerado debe tener exactamente 14 dígitos numéricos.",
      });
    }
  }

  // 5. Ventas con importe exonerado (art. 11.4): exige al menos un dato de exoneración
  if (input.exoneratedAmountCents > 0) {
    const hasExonerationProof =
      isNonEmpty(input.exemptPurchaseOrderNumber) ||
      isNonEmpty(input.exoneratedRegistryCertificate) ||
      isNonEmpty(input.sagRegistryNumber);

    if (!hasExonerationProof) {
      issues.push({
        field: "exemptPurchaseOrderNumber",
        code: "MISSING_EXONERATION_DATA",
        message:
          "Cuando la factura incluye importe exonerado debe consignar al menos uno de: N.º de Orden de Compra Exenta, Constancia del Registro de Exonerados o Registro SAG (art. 11.4).",
      });
    }
  }

  // 6. Moneda extranjera (preparado pero opcional en HNL)
  const currency = (input.currency ?? "HNL").toUpperCase();
  if (currency !== "HNL") {
    if (
      typeof input.exchangeRate !== "number" ||
      !Number.isFinite(input.exchangeRate) ||
      input.exchangeRate <= 0
    ) {
      issues.push({
        field: "exchangeRate",
        code: "INVALID_EXCHANGE_RATE",
        message:
          "Debe indicar la tasa de cambio vigente a la fecha de emisión cuando se factura en moneda distinta al Lempira.",
      });
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function assertValidInvoicePreEmission(
  input: InvoicePreEmissionInput,
  config: FiscalRulesConfig = DEFAULT_FISCAL_RULES_CONFIG,
): void {
  const result = validateInvoicePreEmission(input, config);
  if (!result.valid) {
    const first = result.issues[0]!;
    throw new DomainError(first.code, first.message, {
      field: first.field,
      issues: result.issues,
    });
  }
}
