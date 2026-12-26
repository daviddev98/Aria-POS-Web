import { DomainError } from "./errors";

const RTN_REGEX = /^\d{14}$/;

/**
 * Normaliza un RTN eliminando espacios y guiones.
 * Según la ayuda de la DMC del SAR, el RTN tiene 14 dígitos sin guiones.
 */
export function normalizeRtn(raw: string): string {
  return raw.trim().replace(/[\s-]/g, "");
}

/**
 * Valida únicamente el formato del RTN (14 dígitos numéricos).
 * No existe dígito verificador público; la vigencia la valida exclusivamente el SAR.
 */
export function isValidRtn(raw: string): boolean {
  const normalized = normalizeRtn(raw);
  return RTN_REGEX.test(normalized);
}

export function parseRtn(raw: string, field = "rtn"): string {
  const normalized = normalizeRtn(raw);
  if (!RTN_REGEX.test(normalized)) {
    throw new DomainError(
      "INVALID_RTN",
      "El RTN debe tener exactamente 14 dígitos numéricos (sin letras ni símbolos).",
      { field },
    );
  }
  return normalized;
}
