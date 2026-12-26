import { describe, expect, it } from "vitest";
import { calculateInvoiceTotals } from "@/domain/sar/invoice-calculator";
import { DomainError } from "@/domain/sar/errors";

describe("invoice-calculator (cálculo de ISV 15%, 18%, exento, exonerado, tasa cero y descuentos)", () => {
  it("calcula factura solo gravada 15 %", () => {
    const res = calculateInvoiceTotals([
      {
        description: "Taladro percutor",
        quantity: 2,
        unitPriceCents: 150_000, // L 1,500.00
        taxTreatment: "GRAVADO_15",
        priceIncludesIsv: false,
      },
    ]);

    expect(res.totals.taxableBase15Cents).toBe(300_000);
    expect(res.totals.isv15Cents).toBe(45_000);
    expect(res.totals.subtotalCents).toBe(300_000);
    expect(res.totals.totalCents).toBe(345_000);
  });

  it("calcula factura solo gravada 18 % (bebidas alcohólicas / cigarrillos)", () => {
    const res = calculateInvoiceTotals([
      {
        description: "Caja de cerveza nacional",
        quantity: 1,
        unitPriceCents: 50_000,
        taxTreatment: "GRAVADO_18",
        priceIncludesIsv: false,
      },
    ]);

    expect(res.totals.taxableBase18Cents).toBe(50_000);
    expect(res.totals.isv18Cents).toBe(9_000);
    expect(res.totals.totalCents).toBe(59_000);
  });

  it("calcula mezcla completa: 15%, 18%, exento, exonerado y tasa cero", () => {
    const res = calculateInvoiceTotals([
      {
        description: "Producto 15%",
        quantity: 1,
        unitPriceCents: 100_000,
        taxTreatment: "GRAVADO_15",
        priceIncludesIsv: false,
      },
      {
        description: "Licor 18%",
        quantity: 1,
        unitPriceCents: 50_000,
        taxTreatment: "GRAVADO_18",
        priceIncludesIsv: false,
      },
      {
        description: "Canasta básica exenta",
        quantity: 2,
        unitPriceCents: 12_500,
        taxTreatment: "EXENTO",
        priceIncludesIsv: false,
      },
      {
        description: "Equipo exonerado OCE",
        quantity: 1,
        unitPriceCents: 30_000,
        taxTreatment: "EXONERADO",
        priceIncludesIsv: false,
      },
      {
        description: "Exportación tasa cero",
        quantity: 1,
        unitPriceCents: 40_000,
        taxTreatment: "TASA_CERO",
        priceIncludesIsv: false,
      },
    ]);

    expect(res.totals.taxableBase15Cents).toBe(100_000);
    expect(res.totals.isv15Cents).toBe(15_000);
    expect(res.totals.taxableBase18Cents).toBe(50_000);
    expect(res.totals.isv18Cents).toBe(9_000);
    expect(res.totals.exemptAmountCents).toBe(25_000);
    expect(res.totals.exoneratedAmountCents).toBe(30_000);
    expect(res.totals.zeroRateAmountCents).toBe(40_000);
    expect(res.totals.subtotalCents).toBe(245_000);
    expect(res.totals.totalTaxCents).toBe(24_000);
    expect(res.totals.totalCents).toBe(269_000);
  });

  it("aplica descuento por línea y descuento global prorrateado exactamente", () => {
    const res = calculateInvoiceTotals(
      [
        {
          description: "A",
          quantity: 1,
          unitPriceCents: 10_000,
          taxTreatment: "GRAVADO_15",
          priceIncludesIsv: false,
          lineDiscountCents: 1_000, // neto 9,000
        },
        {
          description: "B",
          quantity: 1,
          unitPriceCents: 3_000,
          taxTreatment: "EXENTO",
          priceIncludesIsv: false, // neto 3,000
        },
      ],
      1_001, // global prorrateado sobre 12,000 (9000 y 3000) -> suma exacta 1,001
    );

    const sumProrated =
      res.lines[0]!.proratedGlobalDiscountCents + res.lines[1]!.proratedGlobalDiscountCents;
    expect(sumProrated).toBe(1_001);
    expect(res.totals.discountsAndRebatesCents).toBe(2_001);
    expect(res.totals.subtotalCents + res.totals.totalTaxCents).toBe(res.totals.totalCents);
  });

  it("extrae correctamente base e ISV en precios con ISV incluido (15% y 18%) garantizando suma exacta", () => {
    const res = calculateInvoiceTotals([
      {
        description: "Artículo 15% incluido",
        quantity: 2,
        unitPriceCents: 5_000, // L 100.00 incluido
        taxTreatment: "GRAVADO_15",
        priceIncludesIsv: true,
      },
      {
        description: "Bebida 18% incluido",
        quantity: 1,
        unitPriceCents: 5_900, // L 59.00 incluido -> base 50.00 + ISV 9.00
        taxTreatment: "GRAVADO_18",
        priceIncludesIsv: true,
      },
    ]);

    expect(res.totals.taxableBase15Cents + res.totals.isv15Cents).toBe(10_000);
    expect(res.totals.taxableBase18Cents).toBe(5_000);
    expect(res.totals.isv18Cents).toBe(900);
    expect(res.totals.totalCents).toBe(15_900);
    expect(res.totals.subtotalCents + res.totals.totalTaxCents).toBe(res.totals.totalCents);
  });

  it("calcula ISV por tasa sobre el total de base (no línea por línea) y soporta cantidades decimales", () => {
    // Tres líneas de L 0.33 (33 centavos) cada una:
    // Línea por línea: round(33*0.15)=5 -> 3*5=15.
    // Por tasa acumulada: base=99 -> round(99*15/100)=round(14.85)=15; con 3 líneas de 34 centavos:
    // base=102 -> round(102*15/100)=round(15.3)=15 (línea por línea 3*round(5.1)=15).
    // Con 2 líneas de L 0.03 (3 centavos): cada línea 3*0.15=0.45->0, pero base total 6*0.15=0.90->1!
    const res = calculateInvoiceTotals([
      {
        description: "Tornillo A",
        quantity: 1,
        unitPriceCents: 3,
        taxTreatment: "GRAVADO_15",
        priceIncludesIsv: false,
      },
      {
        description: "Tornillo B",
        quantity: 1,
        unitPriceCents: 3,
        taxTreatment: "GRAVADO_15",
        priceIncludesIsv: false,
      },
    ]);
    expect(res.totals.taxableBase15Cents).toBe(6);
    expect(res.totals.isv15Cents).toBe(1);
    expect(res.totals.totalCents).toBe(7);

    // Cantidad decimal 1.5 kg * L 33.35 = L 50.025 -> half-up 5003 centavos
    const dec = calculateInvoiceTotals([
      {
        description: "Clavo por libra",
        quantity: "1.5",
        unitPriceCents: 3_335,
        taxTreatment: "GRAVADO_15",
        priceIncludesIsv: false,
      },
    ]);
    expect(dec.totals.taxableBase15Cents).toBe(5_003);
    expect(dec.totals.isv15Cents).toBe(750); // 5003 * 15 / 100 = 750.45 -> 750
    expect(dec.totals.totalCents).toBe(5_753);
  });

  it("rechaza factura sin líneas o descuentos mayores al importe", () => {
    expect(() => calculateInvoiceTotals([])).toThrow(DomainError);
    expect(() =>
      calculateInvoiceTotals([
        {
          description: "Item",
          quantity: 1,
          unitPriceCents: 1_000,
          taxTreatment: "EXENTO",
          priceIncludesIsv: false,
          lineDiscountCents: 1_500,
        },
      ]),
    ).toThrow(DomainError);
    expect(() =>
      calculateInvoiceTotals(
        [
          {
            description: "Item",
            quantity: 1,
            unitPriceCents: 1_000,
            taxTreatment: "EXENTO",
            priceIncludesIsv: false,
          },
        ],
        2_000,
      ),
    ).toThrow(DomainError);
  });
});
