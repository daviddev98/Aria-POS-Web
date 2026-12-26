import { describe, expect, it } from "vitest";
import { isValidRtn, normalizeRtn, parseRtn } from "@/domain/sar/rtn";
import { DomainError } from "@/domain/sar/errors";

describe("rtn (Registro Tributario Nacional - 14 dígitos)", () => {
  it("acepta 14 dígitos numéricos y normaliza guiones o espacios", () => {
    expect(isValidRtn("08011999123456")).toBe(true);
    expect(parseRtn("08011999123456")).toBe("08011999123456");

    expect(normalizeRtn("0801-1999-123456")).toBe("08011999123456");
    expect(isValidRtn("0801-1999-123456")).toBe(true);
    expect(parseRtn(" 0801 1999 123456 ")).toBe("08011999123456");
  });

  it("rechaza longitudes distintas a 14, letras o vacío", () => {
    expect(isValidRtn("0801199912345")).toBe(false); // 13
    expect(isValidRtn("080119991234567")).toBe(false); // 15
    expect(isValidRtn("0801199912345A")).toBe(false); // letras
    expect(isValidRtn("")).toBe(false);
    expect(isValidRtn("   ")).toBe(false);

    expect(() => parseRtn("12345")).toThrow(DomainError);
  });
});
