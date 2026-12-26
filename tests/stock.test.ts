import { describe, expect, it } from "vitest";
import {
  deductStockMilliUnits,
  formatMilliUnits,
  isLowStock,
  quantityToMilliUnits,
  restockMilliUnits,
} from "@/domain/inventory/stock";
import { DomainError } from "@/domain/sar/errors";

describe("inventory stock (existencias en milésimas enteras)", () => {
  it("descuenta, reingresa y formatea cantidades enteras y decimales sin drift flotante", () => {
    expect(quantityToMilliUnits(1.5)).toBe(1500);
    expect(formatMilliUnits(1500)).toBe("1.5");
    expect(formatMilliUnits(10000)).toBe("10");

    const afterSale = deductStockMilliUnits(10_000, "2.5");
    expect(afterSale).toBe(7_500);
    expect(formatMilliUnits(afterSale)).toBe("7.5");

    const afterReturn = restockMilliUnits(afterSale, "1.25");
    expect(afterReturn).toBe(8_750);
    expect(formatMilliUnits(afterReturn)).toBe("8.75");

    expect(isLowStock(2_000, 5_000)).toBe(true);
    expect(isLowStock(6_000, 5_000)).toBe(false);
  });

  it("bloquea existencia insuficiente salvo que se permita stock negativo", () => {
    expect(() => deductStockMilliUnits(1_000, 2, { productName: "Cemento" })).toThrow(DomainError);
    expect(deductStockMilliUnits(1_000, 2, { allowNegative: true })).toBe(-1_000);
    expect(() => restockMilliUnits(1_000, 0)).toThrow(DomainError);
  });
});
