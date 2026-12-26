import { describe, expect, it } from "vitest";
import { CaiAuthorizationState } from "@/domain/sar/cai-authorization";
import {
  assertValidInvoicePreEmission,
  validateInvoicePreEmission,
} from "@/domain/sar/invoice-rules";
import { DomainError } from "@/domain/sar/errors";

const VALID_CAI: CaiAuthorizationState = {
  id: "cai-01",
  cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
  establishment: "000",
  emissionPoint: "001",
  documentTypeCode: "01",
  rangeStart: 1,
  rangeEnd: 1000,
  nextCorrelative: 10,
  expirationDate: "2026-12-31",
  isActive: true,
};

describe("invoice-rules (regla L 10,000, RTN, exonerados y CAI)", () => {
  it("permite consumidor final sin datos hasta L 9,999.99 y exactamente L 10,000.00", () => {
    const res9999 = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 999_999, // L 9,999.99
      exoneratedAmountCents: 0,
      customerType: "CONSUMIDOR_FINAL",
      customerName: "CONSUMIDOR FINAL",
    });
    expect(res9999.valid).toBe(true);

    // Exactamente L 10,000.00 NO obliga porque la norma dice "exceda"
    const resExact10000 = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 1_000_000, // L 10,000.00
      exoneratedAmountCents: 0,
      customerType: "CONSUMIDOR_FINAL",
      customerName: "CONSUMIDOR FINAL",
    });
    expect(resExact10000.valid).toBe(true);
  });

  it("exige nombre y tipo/número de identificación cuando consumidor final excede L 10,000.00", () => {
    const invalid = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 1_000_001, // L 10,000.01
      exoneratedAmountCents: 0,
      customerType: "CONSUMIDOR_FINAL",
      customerName: "CONSUMIDOR FINAL",
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.issues.map((i) => i.field)).toEqual(
      expect.arrayContaining(["customerName", "customerIdType", "customerIdNumber"]),
    );

    const valid = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 1_000_001,
      exoneratedAmountCents: 0,
      customerType: "CONSUMIDOR_FINAL",
      customerName: "María Fernanda López",
      customerIdType: "DNI",
      customerIdNumber: "0801199012345",
    });
    expect(valid.valid).toBe(true);
  });

  it("respeta umbral configurable de consumidor final", () => {
    const invalid = validateInvoicePreEmission(
      {
        documentTypeCode: "01",
        emissionDate: "2026-10-01",
        caiAuthorization: VALID_CAI,
        lineCount: 1,
        totalCents: 500_001,
        exoneratedAmountCents: 0,
        customerType: "CONSUMIDOR_FINAL",
      },
      { consumerFinalThresholdCents: 500_000 },
    );
    expect(invalid.valid).toBe(false);
  });

  it("exige RTN válido de 14 dígitos para obligados tributarios", () => {
    const missing = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 10_000,
      exoneratedAmountCents: 0,
      customerType: "OBLIGADO_TRIBUTARIO",
      customerName: "Ferretería Central, S.A.",
      customerRtn: "",
    });
    expect(missing.valid).toBe(false);
    expect(missing.issues.some((i) => i.code === "MISSING_CUSTOMER_RTN")).toBe(true);

    const ok = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 10_000,
      exoneratedAmountCents: 0,
      customerType: "OBLIGADO_TRIBUTARIO",
      customerName: "Ferretería Central, S.A.",
      customerRtn: "08019001234567",
    });
    expect(ok.valid).toBe(true);
  });

  it("exige al menos un documento de respaldo cuando existe importe exonerado (art. 11.4)", () => {
    const missing = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 50_000,
      exoneratedAmountCents: 50_000,
      customerType: "EXONERADO",
      customerName: "Asociación Educativa Demo",
    });
    expect(missing.valid).toBe(false);
    expect(missing.issues.some((i) => i.code === "MISSING_EXONERATION_DATA")).toBe(true);

    const withOce = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 50_000,
      exoneratedAmountCents: 50_000,
      customerType: "EXONERADO",
      customerName: "Asociación Educativa Demo",
      exemptPurchaseOrderNumber: "OCE-2026-00451",
    });
    expect(withOce.valid).toBe(true);

    const withSag = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 50_000,
      exoneratedAmountCents: 50_000,
      customerType: "EXONERADO",
      customerName: "Productor Agrícola Demo",
      sagRegistryNumber: "SAG-HN-8821",
    });
    expect(withSag.valid).toBe(true);
  });

  it("bloquea emisión con CAI vencido, rango agotado, moneda extranjera sin tasa o documento 04/06", () => {
    const expired = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2027-01-05",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 10_000,
      exoneratedAmountCents: 0,
      customerType: "CONSUMIDOR_FINAL",
    });
    expect(expired.valid).toBe(false);
    expect(expired.issues.some((i) => i.code === "CAI_EXPIRED")).toBe(true);

    const exhausted = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: { ...VALID_CAI, nextCorrelative: 1001 },
      lineCount: 1,
      totalCents: 10_000,
      exoneratedAmountCents: 0,
      customerType: "CONSUMIDOR_FINAL",
    });
    expect(exhausted.valid).toBe(false);
    expect(exhausted.issues.some((i) => i.code === "CAI_RANGE_EXHAUSTED")).toBe(true);

    const foreignNoRate = validateInvoicePreEmission({
      documentTypeCode: "01",
      emissionDate: "2026-10-01",
      caiAuthorization: VALID_CAI,
      lineCount: 1,
      totalCents: 10_000,
      exoneratedAmountCents: 0,
      customerType: "CONSUMIDOR_FINAL",
      currency: "USD",
    });
    expect(foreignNoRate.valid).toBe(false);
    expect(foreignNoRate.issues.some((i) => i.code === "INVALID_EXCHANGE_RATE")).toBe(true);

    expect(() =>
      assertValidInvoicePreEmission({
        documentTypeCode: "04",
        emissionDate: "2026-10-01",
        caiAuthorization: VALID_CAI,
        lineCount: 1,
        totalCents: 10_000,
        exoneratedAmountCents: 0,
        customerType: "CONSUMIDOR_FINAL",
      }),
    ).toThrow(DomainError);
  });
});
