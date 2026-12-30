import { DomainError } from "../sar/errors";

/**
 * Normaliza un código de barras o SKU escaneado eliminando espacios y caracteres de control.
 */
export function normalizeScannedCode(raw: string): string {
  return raw.replace(/[\r\n\t\s]+/g, "").trim();
}

/**
 * Valida un código de barras antes de asignarlo a un producto (4 a 64 caracteres imprimibles).
 */
export function parseProductBarcode(raw: string): string {
  const cleaned = normalizeScannedCode(raw);
  if (cleaned.length < 4 || cleaned.length > 64 || !/^[A-Za-z0-9\-_.]+$/.test(cleaned)) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El código de barras debe tener entre 4 y 64 caracteres alfanuméricos.",
      { field: "barcode" },
    );
  }
  return cleaned;
}

/**
 * Calcula el dígito verificador oficial GS1 EAN-13 para una cadena de 12 dígitos.
 */
export function computeEan13CheckDigit(twelveDigits: string): number {
  if (!/^\d{12}$/.test(twelveDigits)) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Se requieren exactamente 12 dígitos numéricos para calcular el verificador EAN-13.",
    );
  }
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number.parseInt(twelveDigits[i]!, 10);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Genera un código EAN-13 válido con prefijo GS1 Honduras (742) para datos demo.
 */
export function buildHondurasDemoEan13(sequence: number): string {
  const base12 = `742100000${String(sequence).padStart(3, "0")}`;
  const check = computeEan13CheckDigit(base12);
  return `${base12}${check}`;
}

export interface ScannableProductLike {
  id: string;
  sku: string;
  barcode?: string | null;
}

/**
 * Busca un producto a partir de un código escaneado por cámara, lector USB/Bluetooth o tecleado:
 * 1. Coincidencia exacta por `barcode` (normalizado).
 * 2. Equivalencia UPC-A (12 dígitos) <-> EAN-13 con cero inicial (`0` + 12 dígitos).
 * 3. Coincidencia exacta por `sku` (insensible a mayúsculas/minúsculas).
 */
export function findProductByScannedCode<T extends ScannableProductLike>(
  products: readonly T[],
  rawCode: string,
): T | null {
  const normalized = normalizeScannedCode(rawCode);
  if (!normalized) return null;

  const upper = normalized.toUpperCase();
  const isDigitsOnly = /^\d+$/.test(normalized);
  const upcVariant =
    isDigitsOnly && normalized.length === 13 && normalized.startsWith("0")
      ? normalized.slice(1)
      : isDigitsOnly && normalized.length === 12
        ? `0${normalized}`
        : null;

  // 1. Coincidencia exacta por código de barras
  for (const product of products) {
    if (!product.barcode) continue;
    const pBar = normalizeScannedCode(product.barcode);
    if (pBar === normalized || pBar.toUpperCase() === upper) {
      return product;
    }
    if (upcVariant && pBar === upcVariant) {
      return product;
    }
  }

  // 2. Coincidencia por SKU
  for (const product of products) {
    if (normalizeScannedCode(product.sku).toUpperCase() === upper) {
      return product;
    }
  }

  return null;
}
