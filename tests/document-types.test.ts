import { describe, expect, it } from "vitest";
import {
  assertDocumentTypeAllowedForEmission,
  getDocumentTypeDefinition,
  SAR_DOCUMENT_TYPES,
  VIRTUAL_OFFICE_ONLY_ERROR_MESSAGE,
} from "@/domain/sar/document-types";
import { DomainError } from "@/domain/sar/errors";

describe("document-types (catálogo 01..10 y prohibición 04/06 Acuerdo 739-2026)", () => {
  it("contiene el catálogo oficial verificado del Acuerdo 481-2017 (códigos 01 a 10)", () => {
    expect(Object.keys(SAR_DOCUMENT_TYPES).sort()).toEqual([
      "01",
      "02",
      "03",
      "04",
      "05",
      "06",
      "07",
      "08",
      "09",
      "10",
    ]);
    expect(getDocumentTypeDefinition("01")?.name).toBe("Factura");
    expect(getDocumentTypeDefinition("04")?.name).toBe("Recibo por Honorarios Profesionales");
    expect(getDocumentTypeDefinition("06")?.name).toBe("Constancia de Donación");
    expect(getDocumentTypeDefinition("07")?.name).toBe("Nota de Crédito");
    expect(getDocumentTypeDefinition("08")?.name).toBe("Nota de Débito");
    expect(getDocumentTypeDefinition("99")).toBeUndefined();
  });

  it("permite únicamente los tipos implementados en el MVP: 01, 07 y 08", () => {
    expect(assertDocumentTypeAllowedForEmission("01")).toBe("01");
    expect(assertDocumentTypeAllowedForEmission("07")).toBe("07");
    expect(assertDocumentTypeAllowedForEmission("08")).toBe("08");
  });

  it("prohíbe emitir códigos 04 y 06 con el mensaje regulatorio exacto del Acuerdo 739-2026", () => {
    for (const code of ["04", "06"]) {
      try {
        assertDocumentTypeAllowedForEmission(code);
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        const domainErr = err as DomainError;
        expect(domainErr.code).toBe("DOCUMENT_TYPE_FORBIDDEN_VIRTUAL_OFFICE");
        expect(domainErr.message).toBe(VIRTUAL_OFFICE_ONLY_ERROR_MESSAGE);
      }
    }
  });

  it("rechaza tipos no implementados o desconocidos", () => {
    for (const code of ["02", "03", "05", "09", "10", "99"]) {
      try {
        assertDocumentTypeAllowedForEmission(code);
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe("DOCUMENT_TYPE_NOT_IMPLEMENTED");
      }
    }
  });
});
