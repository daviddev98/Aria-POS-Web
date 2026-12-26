import { DomainError } from "./errors";

/**
 * Representación monetaria exacta en centavos (entero seguro).
 * Nunca usar aritmética de punto flotante para dinero ni impuestos.
 */
export type Cents = number;

export interface ExactFraction {
  numerator: bigint;
  denominator: bigint;
}

export function assertValidCents(value: number, field = "amount"): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new DomainError(
      "INVALID_MONEY",
      `El monto en centavos debe ser un entero seguro (recibido: ${String(value)}).`,
      { field },
    );
  }
  return value;
}

export function assertNonNegativeCents(value: number, field = "amount"): Cents {
  assertValidCents(value, field);
  if (value < 0) {
    throw new DomainError("INVALID_MONEY", "El monto no puede ser negativo.", { field });
  }
  return value;
}

export function assertPositiveCents(value: number, field = "amount"): Cents {
  assertValidCents(value, field);
  if (value <= 0) {
    throw new DomainError("INVALID_MONEY", "El monto debe ser mayor que cero.", { field });
  }
  return value;
}

/**
 * Redondeo entero half-up (0.5 redondea alejándose de cero).
 * Para numerador positivo y denominador positivo: floor((2*n + d) / (2*d)).
 */
export function roundDivHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new DomainError("INVALID_MONEY", "División por cero en cálculo monetario.");
  }
  const normalizedNum = denominator < 0n ? -numerator : numerator;
  const normalizedDen = denominator < 0n ? -denominator : denominator;

  if (normalizedNum >= 0n) {
    return (normalizedNum * 2n + normalizedDen) / (2n * normalizedDen);
  }
  const absNum = -normalizedNum;
  return -((absNum * 2n + normalizedDen) / (2n * normalizedDen));
}

export function bigIntToSafeCents(value: bigint, field = "amount"): Cents {
  const num = Number(value);
  if (!Number.isSafeInteger(num)) {
    throw new DomainError(
      "INVALID_MONEY",
      "El resultado monetario excede el rango seguro de enteros.",
      { field },
    );
  }
  return num;
}

/**
 * Convierte un número o cadena decimal (p. ej. "1.5", 2.375, "10.00") en fracción entera exacta.
 * Evita multiplicaciones flotantes.
 */
export function parseDecimalToFraction(value: number | string, field = "value"): ExactFraction {
  const raw = typeof value === "number" ? value.toString() : value.trim().replace(/,/g, "");
  if (raw.length === 0) {
    throw new DomainError("INVALID_MONEY", "El valor numérico no puede estar vacío.", { field });
  }

  // Maneja notación decimal simple (opcional signo)
  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) {
    throw new DomainError("INVALID_MONEY", `Valor numérico inválido: "${raw}".`, { field });
  }

  const sign = match[1] === "-" ? -1n : 1n;
  const intPart = match[2] ?? "0";
  const fracPart = match[3] ?? "";
  const scale = 10n ** BigInt(fracPart.length);
  const digits = BigInt(`${intPart}${fracPart}`);

  return {
    numerator: sign * digits,
    denominator: scale,
  };
}

/**
 * Convierte una cadena o número decimal en Lempiras a centavos exactos con redondeo half-up.
 */
export function lempirasToCents(
  value: number | string,
  options?: { allowNegative?: boolean; field?: string },
): Cents {
  const field = options?.field ?? "amount";
  const frac = parseDecimalToFraction(value, field);
  const centsBig = roundDivHalfUp(frac.numerator * 100n, frac.denominator);
  const cents = bigIntToSafeCents(centsBig, field);
  if (!options?.allowNegative && cents < 0) {
    throw new DomainError("INVALID_MONEY", "El monto no puede ser negativo.", { field });
  }
  return cents;
}

export function addMoney(a: Cents, b: Cents): Cents {
  assertValidCents(a);
  assertValidCents(b);
  return bigIntToSafeCents(BigInt(a) + BigInt(b));
}

export function subtractMoney(a: Cents, b: Cents): Cents {
  assertValidCents(a);
  assertValidCents(b);
  return bigIntToSafeCents(BigInt(a) - BigInt(b));
}

export function sumMoney(values: readonly Cents[]): Cents {
  let acc = 0n;
  for (const v of values) {
    assertValidCents(v);
    acc += BigInt(v);
  }
  return bigIntToSafeCents(acc);
}

/**
 * Multiplica un precio unitario en centavos por una cantidad entera o decimal (ej. 1.5 kg)
 * aplicando redondeo half-up exacto sobre centavos.
 */
export function multiplyMoneyByQuantity(
  unitPriceCents: Cents,
  quantity: number | string,
  field = "quantity",
): Cents {
  assertNonNegativeCents(unitPriceCents, "unitPriceCents");
  const qtyFrac = parseDecimalToFraction(quantity, field);
  if (qtyFrac.numerator <= 0n) {
    throw new DomainError("INVALID_QUANTITY", "La cantidad debe ser mayor que cero.", { field });
  }
  const product = roundDivHalfUp(BigInt(unitPriceCents) * qtyFrac.numerator, qtyFrac.denominator);
  return bigIntToSafeCents(product, field);
}

/**
 * Calcula un porcentaje entero sobre centavos (p. ej. 15% o 18%) con redondeo half-up.
 */
export function applyPercentageCents(baseCents: Cents, percent: number): Cents {
  assertValidCents(baseCents);
  const rateFrac = parseDecimalToFraction(percent, "percent");
  const result = roundDivHalfUp(
    BigInt(baseCents) * rateFrac.numerator,
    rateFrac.denominator * 100n,
  );
  return bigIntToSafeCents(result);
}

/**
 * Extrae la base gravada desde un monto con ISV incluido usando aritmética entera
 * y ajusta el centavo para garantizar que baseCents + isvCents === grossCents.
 */
export function extractTaxInclusive(
  grossCents: Cents,
  ratePercent: 15 | 18,
): { baseCents: Cents; taxCents: Cents } {
  assertNonNegativeCents(grossCents);
  const divisor = BigInt(100 + ratePercent);
  const baseBig = roundDivHalfUp(BigInt(grossCents) * 100n, divisor);
  const baseCents = bigIntToSafeCents(baseBig);
  const taxCents = subtractMoney(grossCents, baseCents);
  return { baseCents, taxCents };
}

/**
 * Formatea centavos en Lempiras hondureños: "L 1,234.50" o "-L 1,234.50".
 */
export function formatLempiras(cents: Cents): string {
  assertValidCents(cents);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-L " : "L "}${wholeFormatted}.${frac}`;
}

/**
 * Formatea centavos como decimal plano sin separador de miles: "1234.50".
 */
export function formatPlainDecimal(cents: Cents): string {
  assertValidCents(cents);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}
