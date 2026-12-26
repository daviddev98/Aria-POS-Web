import { DomainError } from "../sar/errors";
import { parseDecimalToFraction, roundDivHalfUp } from "../sar/money";

/**
 * Convierte una cantidad (ej. 2 o "1.5") a milésimas enteras para evitar drift de punto flotante en inventario.
 */
export function quantityToMilliUnits(quantity: number | string, field = "quantity"): number {
  const frac = parseDecimalToFraction(quantity, field);
  const milli = roundDivHalfUp(frac.numerator * 1000n, frac.denominator);
  const asNum = Number(milli);
  if (!Number.isSafeInteger(asNum)) {
    throw new DomainError("INVALID_QUANTITY", "Cantidad fuera de rango seguro.", { field });
  }
  return asNum;
}

export function formatMilliUnits(milliUnits: number): string {
  const negative = milliUnits < 0;
  const abs = Math.abs(milliUnits);
  const whole = Math.floor(abs / 1000);
  const frac = abs % 1000;
  if (frac === 0) {
    return `${negative ? "-" : ""}${whole}`;
  }
  const trimmedFrac = String(frac).padStart(3, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}.${trimmedFrac}`;
}

export function deductStockMilliUnits(
  currentStockMilli: number,
  quantity: number | string,
  options?: { allowNegative?: boolean; productName?: string },
): number {
  const qtyMilli = quantityToMilliUnits(quantity);
  if (qtyMilli <= 0) {
    throw new DomainError("INVALID_QUANTITY", "La cantidad a descontar debe ser mayor que cero.");
  }
  const next = currentStockMilli - qtyMilli;
  if (!options?.allowNegative && next < 0) {
    const label = options?.productName ? ` de "${options.productName}"` : "";
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      `Existencia insuficiente${label}. Disponible: ${formatMilliUnits(currentStockMilli)}.`,
    );
  }
  return next;
}

export function restockMilliUnits(currentStockMilli: number, quantity: number | string): number {
  const qtyMilli = quantityToMilliUnits(quantity);
  if (qtyMilli <= 0) {
    throw new DomainError("INVALID_QUANTITY", "La cantidad a reingresar debe ser mayor que cero.");
  }
  return currentStockMilli + qtyMilli;
}

export function isLowStock(currentStockMilli: number, minStockMilli: number): boolean {
  return currentStockMilli <= minStockMilli;
}
