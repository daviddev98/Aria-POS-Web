import { DomainError } from "./errors";
import {
  addMoney,
  assertNonNegativeCents,
  bigIntToSafeCents,
  Cents,
  extractTaxInclusive,
  multiplyMoneyByQuantity,
  roundDivHalfUp,
  subtractMoney,
  sumMoney,
} from "./money";
import { calculateIsvForBase, getTaxRatePercent, TaxTreatment } from "./tax";

export interface InvoiceLineInput {
  productId?: string;
  sku?: string;
  description: string;
  quantity: number | string;
  unitPriceCents: Cents;
  taxTreatment: TaxTreatment;
  priceIncludesIsv: boolean;
  lineDiscountCents?: Cents;
}

export interface CalculatedInvoiceLine {
  productId?: string;
  sku?: string;
  description: string;
  quantity: string;
  unitPriceCents: Cents;
  taxTreatment: TaxTreatment;
  priceIncludesIsv: boolean;
  grossBeforeDiscountCents: Cents;
  lineDiscountCents: Cents;
  proratedGlobalDiscountCents: Cents;
  totalDiscountCents: Cents;
  /** Monto neto antes de ISV (base de la línea) */
  netBaseCents: Cents;
  /** ISV informativo de la línea (el ISV oficial de la factura se calcula sobre la base acumulada por tasa) */
  lineIsvCents: Cents;
  lineTotalCents: Cents;
}

export interface InvoiceTaxBreakdown {
  grossAmountCents: Cents;
  discountsAndRebatesCents: Cents;
  subtotalCents: Cents;
  exoneratedAmountCents: Cents;
  exemptAmountCents: Cents;
  zeroRateAmountCents: Cents;
  taxableBase15Cents: Cents;
  taxableBase18Cents: Cents;
  isv15Cents: Cents;
  isv18Cents: Cents;
  totalTaxCents: Cents;
  totalCents: Cents;
}

export interface CalculatedInvoice {
  lines: CalculatedInvoiceLine[];
  totals: InvoiceTaxBreakdown;
}

/**
 * Prorratea un descuento global entero entre las líneas en proporción al neto tras descuento de línea.
 * Garantiza que la suma de los descuentos prorrateados sea exactamente igual a `globalDiscountCents`.
 */
function prorateGlobalDiscount(
  netAmounts: readonly Cents[],
  globalDiscountCents: Cents,
): Cents[] {
  if (globalDiscountCents === 0) {
    return netAmounts.map(() => 0);
  }
  const totalNet = sumMoney(netAmounts);
  if (globalDiscountCents > totalNet) {
    throw new DomainError(
      "INVALID_DISCOUNT",
      "El descuento global no puede superar el subtotal de las líneas.",
      { field: "globalDiscountCents" },
    );
  }
  if (totalNet === 0) {
    return netAmounts.map(() => 0);
  }

  const totalNetBig = BigInt(totalNet);
  const globalBig = BigInt(globalDiscountCents);
  const prorated: Cents[] = netAmounts.map((net) =>
    bigIntToSafeCents(roundDivHalfUp(BigInt(net) * globalBig, totalNetBig)),
  );

  // Ajuste de diferencia de redondeo sobre la línea de mayor monto que admita el ajuste
  let diff = subtractMoney(globalDiscountCents, sumMoney(prorated));
  if (diff !== 0) {
    const indicesBySize = netAmounts
      .map((amount, index) => ({ amount, index }))
      .sort((a, b) => b.amount - a.amount);

    for (const { index, amount } of indicesBySize) {
      if (diff === 0) break;
      const current = prorated[index]!;
      const candidate = current + diff;
      if (candidate >= 0 && candidate <= amount) {
        prorated[index] = candidate;
        diff = 0;
      }
    }
  }

  return prorated;
}

/**
 * Calcula los totales de factura o nota según las reglas del SAR Honduras (Acuerdo 481-2017):
 * - Todos los montos en centavos enteros (sin aritmética flotante).
 * - Descuentos por línea y global prorrateado aplicados antes del cálculo de ISV.
 * - ISV calculado por tasa (15% y 18%) sobre la base acumulada total de esa tasa (redondeo half-up).
 * - Si el precio incluye ISV, la base se extrae por tasa en aritmética entera garantizando
 *   que base + ISV = monto con ISV incluido.
 */
export function calculateInvoiceTotals(
  lines: readonly InvoiceLineInput[],
  globalDiscountCents: Cents = 0,
): CalculatedInvoice {
  assertNonNegativeCents(globalDiscountCents, "globalDiscountCents");

  if (lines.length === 0) {
    throw new DomainError(
      "EMPTY_INVOICE_LINES",
      "El documento fiscal debe tener al menos una línea de detalle.",
      { field: "lines" },
    );
  }

  // 1. Calcular bruto y neto tras descuento de línea
  const prelim = lines.map((line, index) => {
    const gross = multiplyMoneyByQuantity(
      line.unitPriceCents,
      line.quantity,
      `lines.${index}.quantity`,
    );
    const lineDiscount = line.lineDiscountCents ?? 0;
    assertNonNegativeCents(lineDiscount, `lines.${index}.lineDiscountCents`);
    if (lineDiscount > gross) {
      throw new DomainError(
        "INVALID_DISCOUNT",
        `El descuento de la línea "${line.description}" no puede superar su importe bruto.`,
        { field: `lines.${index}.lineDiscountCents` },
      );
    }
    const netAfterLineDiscount = subtractMoney(gross, lineDiscount);
    return {
      line,
      gross,
      lineDiscount,
      netAfterLineDiscount,
    };
  });

  // 2. Prorratear descuento global
  const proratedGlobal = prorateGlobalDiscount(
    prelim.map((p) => p.netAfterLineDiscount),
    globalDiscountCents,
  );

  // 3. Acumular por tratamiento fiscal separando líneas con ISV incluido vs no incluido
  let exemptAmountCents = 0;
  let exoneratedAmountCents = 0;
  let zeroRateAmountCents = 0;

  let exclusiveBase15Cents = 0;
  let exclusiveBase18Cents = 0;
  let inclusiveGross15Cents = 0;
  let inclusiveGross18Cents = 0;

  let grossAmountCents = 0;
  let discountsAndRebatesCents = 0;

  const calculatedLines: CalculatedInvoiceLine[] = prelim.map((item, idx) => {
    const proratedDiscount = proratedGlobal[idx]!;
    const totalLineDiscount = addMoney(item.lineDiscount, proratedDiscount);
    const netAfterAllDiscounts = subtractMoney(item.netAfterLineDiscount, proratedDiscount);

    grossAmountCents = addMoney(grossAmountCents, item.gross);
    discountsAndRebatesCents = addMoney(discountsAndRebatesCents, totalLineDiscount);

    const rate = getTaxRatePercent(item.line.taxTreatment);
    let lineBase = netAfterAllDiscounts;
    let lineIsv = 0;
    let lineTotal = netAfterAllDiscounts;

    if (item.line.taxTreatment === "EXENTO") {
      exemptAmountCents = addMoney(exemptAmountCents, netAfterAllDiscounts);
    } else if (item.line.taxTreatment === "EXONERADO") {
      exoneratedAmountCents = addMoney(exoneratedAmountCents, netAfterAllDiscounts);
    } else if (item.line.taxTreatment === "TASA_CERO") {
      zeroRateAmountCents = addMoney(zeroRateAmountCents, netAfterAllDiscounts);
    } else if (item.line.taxTreatment === "GRAVADO_15") {
      if (item.line.priceIncludesIsv) {
        inclusiveGross15Cents = addMoney(inclusiveGross15Cents, netAfterAllDiscounts);
        const extracted = extractTaxInclusive(netAfterAllDiscounts, 15);
        lineBase = extracted.baseCents;
        lineIsv = extracted.taxCents;
        lineTotal = netAfterAllDiscounts;
      } else {
        exclusiveBase15Cents = addMoney(exclusiveBase15Cents, netAfterAllDiscounts);
        lineBase = netAfterAllDiscounts;
        lineIsv = calculateIsvForBase(netAfterAllDiscounts, rate);
        lineTotal = addMoney(lineBase, lineIsv);
      }
    } else if (item.line.taxTreatment === "GRAVADO_18") {
      if (item.line.priceIncludesIsv) {
        inclusiveGross18Cents = addMoney(inclusiveGross18Cents, netAfterAllDiscounts);
        const extracted = extractTaxInclusive(netAfterAllDiscounts, 18);
        lineBase = extracted.baseCents;
        lineIsv = extracted.taxCents;
        lineTotal = netAfterAllDiscounts;
      } else {
        exclusiveBase18Cents = addMoney(exclusiveBase18Cents, netAfterAllDiscounts);
        lineBase = netAfterAllDiscounts;
        lineIsv = calculateIsvForBase(netAfterAllDiscounts, rate);
        lineTotal = addMoney(lineBase, lineIsv);
      }
    }

    return {
      productId: item.line.productId,
      sku: item.line.sku,
      description: item.line.description,
      quantity: String(item.line.quantity),
      unitPriceCents: item.line.unitPriceCents,
      taxTreatment: item.line.taxTreatment,
      priceIncludesIsv: item.line.priceIncludesIsv,
      grossBeforeDiscountCents: item.gross,
      lineDiscountCents: item.lineDiscount,
      proratedGlobalDiscountCents: proratedDiscount,
      totalDiscountCents: totalLineDiscount,
      netBaseCents: lineBase,
      lineIsvCents: lineIsv,
      lineTotalCents: lineTotal,
    };
  });

  // 4. Cálculo del ISV consolidado por tasa (no línea por línea)
  const inclusive15 =
    inclusiveGross15Cents > 0
      ? extractTaxInclusive(inclusiveGross15Cents, 15)
      : { baseCents: 0, taxCents: 0 };
  const inclusive18 =
    inclusiveGross18Cents > 0
      ? extractTaxInclusive(inclusiveGross18Cents, 18)
      : { baseCents: 0, taxCents: 0 };

  const taxableBase15Cents = addMoney(exclusiveBase15Cents, inclusive15.baseCents);
  const taxableBase18Cents = addMoney(exclusiveBase18Cents, inclusive18.baseCents);

  const isv15Cents = addMoney(
    calculateIsvForBase(exclusiveBase15Cents, 15),
    inclusive15.taxCents,
  );
  const isv18Cents = addMoney(
    calculateIsvForBase(exclusiveBase18Cents, 18),
    inclusive18.taxCents,
  );

  const subtotalCents = sumMoney([
    exoneratedAmountCents,
    exemptAmountCents,
    zeroRateAmountCents,
    taxableBase15Cents,
    taxableBase18Cents,
  ]);
  const totalTaxCents = addMoney(isv15Cents, isv18Cents);
  const totalCents = addMoney(subtotalCents, totalTaxCents);

  return {
    lines: calculatedLines,
    totals: {
      grossAmountCents,
      discountsAndRebatesCents,
      subtotalCents,
      exoneratedAmountCents,
      exemptAmountCents,
      zeroRateAmountCents,
      taxableBase15Cents,
      taxableBase18Cents,
      isv15Cents,
      isv18Cents,
      totalTaxCents,
      totalCents,
    },
  };
}
