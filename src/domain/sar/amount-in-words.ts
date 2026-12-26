import { assertNonNegativeCents, Cents } from "./money";

const UNITS = [
  "",
  "UN",
  "DOS",
  "TRES",
  "CUATRO",
  "CINCO",
  "SEIS",
  "SIETE",
  "OCHO",
  "NUEVE",
] as const;

const TEENS = [
  "DIEZ",
  "ONCE",
  "DOCE",
  "TRECE",
  "CATORCE",
  "QUINCE",
  "DIECISÉIS",
  "DIECISIETE",
  "DIECIOCHO",
  "DIECINUEVE",
] as const;

const TWENTIES = [
  "VEINTE",
  "VEINTIÚN",
  "VEINTIDÓS",
  "VEINTITRÉS",
  "VEINTICUATRO",
  "VEINTICINCO",
  "VEINTISÉIS",
  "VEINTISIETE",
  "VEINTIOCHO",
  "VEINTINUEVE",
] as const;

const TENS = [
  "",
  "DIEZ",
  "VEINTE",
  "TREINTA",
  "CUARENTA",
  "CINCUENTA",
  "SESENTA",
  "SETENTA",
  "OCHENTA",
  "NOVENTA",
] as const;

const HUNDREDS = [
  "",
  "CIENTO",
  "DOSCIENTOS",
  "TRESCIENTOS",
  "CUATROCIENTOS",
  "QUINIENTOS",
  "SEISCIENTOS",
  "SETECIENTOS",
  "OCHOCIENTOS",
  "NOVECIENTOS",
] as const;

function convertBelowThousand(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "CIEN";

  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const remainder = n % 100;

  if (hundreds > 0) {
    parts.push(HUNDREDS[hundreds]!);
  }

  if (remainder > 0) {
    if (remainder < 10) {
      parts.push(UNITS[remainder]!);
    } else if (remainder < 20) {
      parts.push(TEENS[remainder - 10]!);
    } else if (remainder < 30) {
      parts.push(TWENTIES[remainder - 20]!);
    } else {
      const ten = Math.floor(remainder / 10);
      const unit = remainder % 10;
      if (unit === 0) {
        parts.push(TENS[ten]!);
      } else {
        parts.push(`${TENS[ten]!} Y ${UNITS[unit]!}`);
      }
    }
  }

  return parts.join(" ");
}

function convertIntegerToSpanishWords(whole: number): string {
  if (whole === 0) return "CERO";

  const billions = Math.floor(whole / 1_000_000_000);
  const afterBillions = whole % 1_000_000_000;
  const millions = Math.floor(afterBillions / 1_000_000);
  const afterMillions = afterBillions % 1_000_000;
  const thousands = Math.floor(afterMillions / 1_000);
  const remainder = afterMillions % 1_000;

  const segments: string[] = [];

  if (billions > 0) {
    if (billions === 1) {
      segments.push("MIL");
    } else {
      segments.push(`${convertBelowThousand(billions)} MIL`);
    }
    if (millions === 0) {
      segments.push("MILLONES");
    }
  }

  if (millions > 0) {
    if (billions === 0 && millions === 1) {
      segments.push("UN MILLÓN");
    } else {
      segments.push(`${convertBelowThousand(millions)} MILLONES`);
    }
  }

  if (thousands > 0) {
    if (thousands === 1) {
      segments.push("MIL");
    } else {
      segments.push(`${convertBelowThousand(thousands)} MIL`);
    }
  }

  if (remainder > 0) {
    segments.push(convertBelowThousand(remainder));
  }

  return segments.join(" ");
}

/**
 * Convierte un monto entero en centavos a su expresión literal oficial en español (Lempiras).
 * Convenciones documentadas:
 * - 0.00 -> "CERO LEMPIRAS CON 00/100"
 * - 1.00 -> "UN LEMPIRA CON 00/100" (singular para exactamente 1 unidad entera)
 * - 1,000,000.00 -> "UN MILLÓN DE LEMPIRAS CON 00/100" (preposición "DE" en múltiplos exactos de millón)
 * - Usa apócope ("UN", "VEINTIÚN", "TREINTA Y UN") ante sustantivo masculino "LEMPIRAS" / "MIL".
 */
export function amountInWordsLempiras(cents: Cents): string {
  assertNonNegativeCents(cents, "totalCents");

  const whole = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, "0");

  const words = convertIntegerToSpanishWords(whole);
  const isExactMillion = whole >= 1_000_000 && whole % 1_000_000 === 0;
  const currencyLabel =
    whole === 1 ? "LEMPIRA" : isExactMillion ? "DE LEMPIRAS" : "LEMPIRAS";

  return `${words} ${currencyLabel} CON ${centavos}/100`;
}
