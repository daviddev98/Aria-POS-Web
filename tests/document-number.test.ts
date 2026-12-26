import { describe, expect, it } from "vitest";
import {
  formatDocumentNumber,
  formatDocumentNumberForDmc,
  nextCorrelativeInSequence,
  parseDocumentNumber,
} from "@/domain/sar/document-number";
import { DomainError } from "@/domain/sar/errors";

describe("document-number (16 dígitos SAR y formato DMC)", () => {
  it("formatea 000-001-01-00000001 con relleno de ceros y soporta hasta 99999999", () => {
    expect(formatDocumentNumber("000", "001", "01", 1)).toBe("000-001-01-00000001");
    expect(formatDocumentNumber("001", "007", "01", 42)).toBe("001-007-01-00000042");
    expect(formatDocumentNumber("000", "001", "01", 99_999_999)).toBe("000-001-01-99999999");
    expect(nextCorrelativeInSequence(99_999_999)).toBe(1);
    expect(nextCorrelativeInSequence(1)).toBe(2);
  });

  it("rechaza correlativos fuera de 1..99999999 y segmentos con longitud incorrecta", () => {
    expect(() => formatDocumentNumber("000", "001", "01", 0)).toThrow(DomainError);
    expect(() => formatDocumentNumber("000", "001", "01", -1)).toThrow(DomainError);
    expect(() => formatDocumentNumber("000", "001", "01", 100_000_000)).toThrow(DomainError);
    expect(() => formatDocumentNumber("00", "001", "01", 1)).toThrow(DomainError);
    expect(() => formatDocumentNumber("000", "01", "01", 1)).toThrow(DomainError);
    expect(() => formatDocumentNumber("000", "001", "1", 1)).toThrow(DomainError);
    expect(() => formatDocumentNumber("000", "001", "001", 1)).toThrow(DomainError);
  });

  it("convierte a formato DMC con plecas y realiza parseo inverso", () => {
    expect(formatDocumentNumberForDmc("001-007-01-00000001")).toBe("001/007/01/00000001");

    const parsedDash = parseDocumentNumber("001-007-01-00000001");
    expect(parsedDash).toEqual({
      establishment: "001",
      emissionPoint: "007",
      documentType: "01",
      correlative: 1,
      identifier: "001-007-01",
      formatted: "001-007-01-00000001",
      dmcFormatted: "001/007/01/00000001",
    });

    const parsedSlash = parseDocumentNumber("001/007/01/00000001");
    expect(parsedSlash.formatted).toBe("001-007-01-00000001");
    expect(parsedSlash.correlative).toBe(1);

    expect(() => parseDocumentNumber("001-007-01-00000000")).toThrow(DomainError);
    expect(() => parseDocumentNumber("001-007/01-00000001")).toThrow(DomainError);
  });
});
