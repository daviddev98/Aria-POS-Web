import { DomainError } from "./errors";

/**
 * Patrón vigente usado por el SAR (ejemplo oficial de ayuda DMC agosto 2026):
 * 19AB25-ED1000-1D76E0-632D08-14ACAF-9D (6-6-6-6-6-2 = 37 caracteres con guiones).
 * Configurable en caso de que el SAR modifique la estructura.
 */
export const DEFAULT_CAI_PATTERN =
  /^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{2}$/;

export const MAX_CAI_LENGTH = 37;

export interface CaiFormatConfig {
  pattern?: RegExp;
  maxLength?: number;
}

export function normalizeCai(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

export function isValidCai(raw: string, config?: CaiFormatConfig): boolean {
  const normalized = normalizeCai(raw);
  const pattern = config?.pattern ?? DEFAULT_CAI_PATTERN;
  const maxLength = config?.maxLength ?? MAX_CAI_LENGTH;

  if (normalized.length === 0 || normalized.length > maxLength) {
    return false;
  }
  return pattern.test(normalized);
}

export function parseCai(raw: string, config?: CaiFormatConfig, field = "cai"): string {
  const normalized = normalizeCai(raw);
  if (!isValidCai(normalized, config)) {
    throw new DomainError(
      "INVALID_CAI",
      "El CAI debe tener formato XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XX (37 caracteres alfanuméricos separados por guiones).",
      { field },
    );
  }
  return normalized;
}
