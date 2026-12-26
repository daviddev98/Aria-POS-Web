import { describe, expect, it } from "vitest";
import {
  addMoney,
  applyPercentageCents,
  assertNonNegativeCents,
  assertPositiveCents,
  assertValidCents,
  extractTaxInclusive,
  formatLempiras,
  formatPlainDecimal,
  lempirasToCents,
  multiplyMoneyByQuantity,
  roundDivHalfUp,
  subtractMoney,
  sumMoney,
} from "@/domain/sar/money";
import { DomainError } from "@/domain/sar/errors";

describe("money (centavos exactos)", () => {
  it("realiza sumas y restas exactas en centavos sin errores de punto flotante (0.1 + 0.2 = 0.30)", () => {
    const a = lempirasToCents("0.1");
    const b = lempirasToCents("0.2");
    const sum = addMoney(a, b);

    expect(a).toBe(10);
    expect(b).toBe(20);
    expect(sum).toBe(30);
    expect(formatPlainDecimal(sum)).toBe("0.30");
    expect(subtractMoney(sum, a)).toBe(20);
    expect(sumMoney([10, 20, 70])).toBe(100);
  });

  it("multiplica por cantidades decimales con redondeo half-up exacto", () => {
    // L 10.05 * 1.5 kg = L 15.075 -> half-up => L 15.08 (1508 centavos)
    expect(multiplyMoneyByQuantity(1005, 1.5)).toBe(1508);
    expect(multiplyMoneyByQuantity(1005, "1.5")).toBe(1508);
    // L 10.04 * 1.5 kg = L 15.06
    expect(multiplyMoneyByQuantity(1004, "1.5")).toBe(1506);
    // L 3.33 * 1.5 = 4.995 -> 5.00 (500 centavos)
    expect(multiplyMoneyByQuantity(333, "1.5")).toBe(500);
    // Exact half-up edge: 1/2 = 1, 49/100 = 0, 50/100 = 1
    expect(roundDivHalfUp(1n, 2n)).toBe(1n);
    expect(roundDivHalfUp(49n, 100n)).toBe(0n);
    expect(roundDivHalfUp(50n, 100n)).toBe(1n);
    expect(roundDivHalfUp(-1n, 2n)).toBe(-1n);
  });

  it("formatea montos en Lempiras hondureños y decimal plano", () => {
    expect(formatLempiras(0)).toBe("L 0.00");
    expect(formatLempiras(123450)).toBe("L 1,234.50");
    expect(formatLempiras(1040750)).toBe("L 10,407.50");
    expect(formatLempiras(-50025)).toBe("-L 500.25");
    expect(formatPlainDecimal(123450)).toBe("1234.50");
    expect(formatPlainDecimal(-50025)).toBe("-500.25");
  });

  it("extrae base e ISV desde precio con ISV incluido garantizando base + ISV = total", () => {
    const exact = extractTaxInclusive(11500, 15);
    expect(exact).toEqual({ baseCents: 10000, taxCents: 1500 });

    const tricky = extractTaxInclusive(10000, 15);
    expect(tricky.baseCents + tricky.taxCents).toBe(10000);
    expect(tricky.baseCents).toBe(8696);
    expect(tricky.taxCents).toBe(1304);

    const rate18 = extractTaxInclusive(11800, 18);
    expect(rate18).toEqual({ baseCents: 10000, taxCents: 1800 });

    const odd18 = extractTaxInclusive(5000, 18);
    expect(odd18.baseCents + odd18.taxCents).toBe(5000);
  });

  it("aplica porcentaje entero con redondeo half-up", () => {
    expect(applyPercentageCents(10000, 15)).toBe(1500);
    expect(applyPercentageCents(1003, 15)).toBe(150); // 150.45 -> 150
    expect(applyPercentageCents(1010, 15)).toBe(152); // 151.50 -> 152 (half-up)
  });

  it("rechaza montos negativos, flotantes o cantidades inválidas donde no correspondan", () => {
    expect(() => assertValidCents(10.5)).toThrow(DomainError);
    expect(() => assertNonNegativeCents(-1)).toThrow(DomainError);
    expect(() => assertPositiveCents(0)).toThrow(DomainError);
    expect(() => lempirasToCents("-5.00")).toThrow(DomainError);
    expect(lempirasToCents("-5.00", { allowNegative: true })).toBe(-500);
    expect(() => lempirasToCents("abc")).toThrow(DomainError);
    expect(() => lempirasToCents("")).toThrow(DomainError);
    expect(() => multiplyMoneyByQuantity(100, 0)).toThrow(DomainError);
    expect(() => multiplyMoneyByQuantity(100, -2)).toThrow(DomainError);
    expect(() => roundDivHalfUp(10n, 0n)).toThrow(DomainError);
  });
});
