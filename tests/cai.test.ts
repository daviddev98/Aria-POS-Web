import { describe, expect, it } from "vitest";
import { isValidCai, normalizeCai, parseCai } from "@/domain/sar/cai";
import { DomainError } from "@/domain/sar/errors";

describe("cai (Clave de Autorización de Impresión)", () => {
  const OFFICIAL_EXAMPLE = "19AB25-ED1000-1D76E0-632D08-14ACAF-9D";

  it("acepta el formato oficial del SAR 6-6-6-6-6-2 (37 caracteres)", () => {
    expect(OFFICIAL_EXAMPLE.length).toBe(37);
    expect(isValidCai(OFFICIAL_EXAMPLE)).toBe(true);
    expect(parseCai(OFFICIAL_EXAMPLE)).toBe(OFFICIAL_EXAMPLE);
  });

  it("acepta minúsculas y espacios, normalizándolos a mayúsculas sin espacios", () => {
    const messy = " 19ab25-ed1000-1d76e0-632d08-14acaf-9d ";
    expect(normalizeCai(messy)).toBe(OFFICIAL_EXAMPLE);
    expect(isValidCai(messy)).toBe(true);
    expect(parseCai(messy)).toBe(OFFICIAL_EXAMPLE);
  });

  it("rechaza grupos de largo incorrecto, caracteres no alfanuméricos, falta de guiones y longitud > 37", () => {
    // Grupo corto
    expect(isValidCai("19AB2-ED1000-1D76E0-632D08-14ACAF-9D")).toBe(false);
    // Último grupo con 3 caracteres (38 total > 37)
    expect(isValidCai("19AB25-ED1000-1D76E0-632D08-14ACAF-9D1")).toBe(false);
    // Caracteres no alfanuméricos
    expect(isValidCai("19AB2$-ED1000-1D76E0-632D08-14ACAF-9D")).toBe(false);
    // Sin guiones
    expect(isValidCai("19AB25ED10001D76E0632D0814ACAF9D")).toBe(false);
    // Vacío
    expect(isValidCai("")).toBe(false);

    expect(() => parseCai("INVALIDO")).toThrow(DomainError);
  });

  it("permite patrón configurable en caso de cambio normativo del SAR", () => {
    expect(isValidCai("ABC-1234", { pattern: /^[A-Z]{3}-\d{4}$/, maxLength: 10 })).toBe(true);
  });
});
