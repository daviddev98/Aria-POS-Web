import { describe, expect, it } from "vitest";
import {
  buildHondurasDemoEan13,
  computeEan13CheckDigit,
  findProductByScannedCode,
  normalizeScannedCode,
  parseProductBarcode,
} from "@/domain/inventory/barcode";

describe("barcode (escaneo de códigos de barras EAN-13 / UPC-A / SKU en POS)", () => {
  it("calcula dígito verificador EAN-13 GS1 Honduras (742) y normaliza entradas", () => {
    expect(normalizeScannedCode(" 7421000000018 \r\n")).toBe("7421000000018");
    expect(computeEan13CheckDigit("742100000001")).toBe(3);
    expect(buildHondurasDemoEan13(1)).toBe("7421000000013");
    expect(buildHondurasDemoEan13(1)).toHaveLength(13);

    expect(parseProductBarcode(" 049000042566 ")).toBe("049000042566");
    expect(() => parseProductBarcode("12")).toThrow();
    expect(() => parseProductBarcode("abc$%")).toThrow();
    expect(() => computeEan13CheckDigit("123")).toThrow();
  });

  it("encuentra productos por EAN-13, equivalencia UPC-A <-> EAN-13 con cero inicial y SKU", () => {
    const catalog = [
      { id: "1", sku: "ABA-007", barcode: "7421000000075" },
      { id: "2", sku: "BEB-001", barcode: "049000042566" }, // UPC-A 12 dígitos
      { id: "3", sku: "EXE-001", barcode: null },
    ];

    expect(findProductByScannedCode(catalog, "7421000000075")?.id).toBe("1");
    // Escáner lee UPC-A de 12 dígitos como EAN-13 con 0 inicial
    expect(findProductByScannedCode(catalog, "0049000042566")?.id).toBe("2");
    // Búsqueda por SKU insensible a mayúsculas
    expect(findProductByScannedCode(catalog, "exe-001")?.id).toBe("3");
    expect(findProductByScannedCode(catalog, "9999999999999")).toBeNull();
    expect(findProductByScannedCode(catalog, "   ")).toBeNull();
  });
});
