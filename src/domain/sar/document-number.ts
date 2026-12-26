import { DomainError } from "./errors";

export const MIN_CORRELATIVE = 1;
export const MAX_CORRELATIVE = 99_999_999;

const THREE_DIGITS = /^\d{3}$/;
const TWO_DIGITS = /^\d{2}$/;
const DOCUMENT_NUMBER_REGEX = /^(\d{3})([-/\s])(\d{3})\2(\d{2})\2(\d{8})$/;

export interface ParsedDocumentNumber {
  establishment: string;
  emissionPoint: string;
  documentType: string;
  correlative: number;
  /** Primeros tres grupos: NNN-NNN-NN */
  identifier: string;
  /** Formato impreso oficial con guiones: NNN-NNN-NN-NNNNNNNN */
  formatted: string;
  /** Formato requerido por la plantilla DMC con plecas: NNN/NNN/NN/NNNNNNNN */
  dmcFormatted: string;
}

export function assertValidCorrelative(correlative: number, field = "correlative"): number {
  if (
    !Number.isSafeInteger(correlative) ||
    correlative < MIN_CORRELATIVE ||
    correlative > MAX_CORRELATIVE
  ) {
    throw new DomainError(
      "INVALID_DOCUMENT_NUMBER",
      `El correlativo debe ser un entero entre ${MIN_CORRELATIVE} y ${MAX_CORRELATIVE}.`,
      { field },
    );
  }
  return correlative;
}

export function formatDocumentNumber(
  establishment: string,
  emissionPoint: string,
  documentType: string,
  correlative: number,
): string {
  if (!THREE_DIGITS.test(establishment)) {
    throw new DomainError(
      "INVALID_DOCUMENT_NUMBER",
      "El código de establecimiento debe tener exactamente 3 dígitos (ej. 000).",
      { field: "establishment" },
    );
  }
  if (!THREE_DIGITS.test(emissionPoint)) {
    throw new DomainError(
      "INVALID_DOCUMENT_NUMBER",
      "El punto de emisión debe tener exactamente 3 dígitos (ej. 001).",
      { field: "emissionPoint" },
    );
  }
  if (!TWO_DIGITS.test(documentType)) {
    throw new DomainError(
      "INVALID_DOCUMENT_NUMBER",
      "El tipo de documento debe tener exactamente 2 dígitos (ej. 01).",
      { field: "documentType" },
    );
  }
  assertValidCorrelative(correlative);

  const paddedCorrelative = String(correlative).padStart(8, "0");
  return `${establishment}-${emissionPoint}-${documentType}-${paddedCorrelative}`;
}

export function parseDocumentNumber(raw: string, field = "documentNumber"): ParsedDocumentNumber {
  const trimmed = raw.trim();
  const match = DOCUMENT_NUMBER_REGEX.exec(trimmed);
  if (!match || match[2] === " ") {
    throw new DomainError(
      "INVALID_DOCUMENT_NUMBER",
      `Número correlativo inválido: "${raw}". Debe tener 16 dígitos con formato NNN-NNN-NN-NNNNNNNN o NNN/NNN/NN/NNNNNNNN.`,
      { field },
    );
  }

  const establishment = match[1]!;
  const emissionPoint = match[3]!;
  const documentType = match[4]!;
  const correlativeStr = match[5]!;
  const correlative = Number.parseInt(correlativeStr, 10);

  assertValidCorrelative(correlative, field);

  const formatted = `${establishment}-${emissionPoint}-${documentType}-${correlativeStr}`;
  const dmcFormatted = `${establishment}/${emissionPoint}/${documentType}/${correlativeStr}`;
  const identifier = `${establishment}-${emissionPoint}-${documentType}`;

  return {
    establishment,
    emissionPoint,
    documentType,
    correlative,
    identifier,
    formatted,
    dmcFormatted,
  };
}

/**
 * Convierte un número fiscal de guiones a formato DMC con plecas:
 * 001-007-01-00000001 -> 001/007/01/00000001
 */
export function formatDocumentNumberForDmc(documentNumber: string): string {
  return parseDocumentNumber(documentNumber).dmcFormatted;
}

/**
 * Calcula el siguiente correlativo; según Acuerdo 481-2017, al llegar a 99999999 se reinicia a 1.
 */
export function nextCorrelativeInSequence(current: number): number {
  assertValidCorrelative(current);
  return current === MAX_CORRELATIVE ? MIN_CORRELATIVE : current + 1;
}
