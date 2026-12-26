import { DomainError } from "./errors";

export type SarDocumentTypeCode =
  | "01"
  | "02"
  | "03"
  | "04"
  | "05"
  | "06"
  | "07"
  | "08"
  | "09"
  | "10";

export type EmittableDocumentTypeCode = "01" | "07" | "08";

export interface SarDocumentTypeDefinition {
  readonly code: SarDocumentTypeCode;
  readonly name: string;
  readonly shortName: string;
  readonly allowedInMvp: boolean;
  readonly forbiddenVirtualOfficeOnly: boolean;
  readonly notes: string;
}

export const VIRTUAL_OFFICE_ONLY_ERROR_MESSAGE =
  "Este documento solo puede emitirse en la Oficina Virtual del SAR (Acuerdo 739-2026)";

export const SAR_DOCUMENT_TYPES: Readonly<Record<SarDocumentTypeCode, SarDocumentTypeDefinition>> = {
  "01": {
    code: "01",
    name: "Factura",
    shortName: "Factura",
    allowedInMvp: true,
    forbiddenVirtualOfficeOnly: false,
    notes: "Documento fiscal principal de venta.",
  },
  "02": {
    code: "02",
    name: "Factura Prevalorada",
    shortName: "Fact. Prevalorada",
    allowedInMvp: false,
    forbiddenVirtualOfficeOnly: false,
    notes: "Solo catálogo en el MVP.",
  },
  "03": {
    code: "03",
    name: "Ticket",
    shortName: "Ticket",
    allowedInMvp: false,
    forbiddenVirtualOfficeOnly: false,
    notes: "Solo catálogo en el MVP.",
  },
  "04": {
    code: "04",
    name: "Recibo por Honorarios Profesionales",
    shortName: "Recibo Honorarios",
    allowedInMvp: false,
    forbiddenVirtualOfficeOnly: true,
    notes: "Prohibido emitir fuera de la Oficina Virtual del SAR (Acuerdo 739-2026, arts. 47 y 53-A).",
  },
  "05": {
    code: "05",
    name: "Boleta de Compra",
    shortName: "Boleta de Compra",
    allowedInMvp: false,
    forbiddenVirtualOfficeOnly: false,
    notes: "Solo catálogo; puede registrarse en compras.",
  },
  "06": {
    code: "06",
    name: "Constancia de Donación",
    shortName: "Const. Donación",
    allowedInMvp: false,
    forbiddenVirtualOfficeOnly: true,
    notes: "Prohibido emitir fuera de la Oficina Virtual del SAR (Acuerdo 739-2026, arts. 47 y 53-A).",
  },
  "07": {
    code: "07",
    name: "Nota de Crédito",
    shortName: "Nota Crédito",
    allowedInMvp: true,
    forbiddenVirtualOfficeOnly: false,
    notes: "Documento complementario para devoluciones, descuentos posteriores o ajustes.",
  },
  "08": {
    code: "08",
    name: "Nota de Débito",
    shortName: "Nota Débito",
    allowedInMvp: true,
    forbiddenVirtualOfficeOnly: false,
    notes: "Documento complementario que incrementa el valor de una operación facturada.",
  },
  "09": {
    code: "09",
    name: "Guía de Remisión",
    shortName: "Guía Remisión",
    allowedInMvp: false,
    forbiddenVirtualOfficeOnly: false,
    notes: "Fase posterior.",
  },
  "10": {
    code: "10",
    name: "Comprobante de Retención",
    shortName: "Comp. Retención",
    allowedInMvp: false,
    forbiddenVirtualOfficeOnly: false,
    notes: "Fase posterior.",
  },
};

export const EMITTABLE_DOCUMENT_TYPES: readonly EmittableDocumentTypeCode[] = ["01", "07", "08"];

export const SAR_DOCUMENT_TYPE_LIST: readonly SarDocumentTypeDefinition[] = [
  SAR_DOCUMENT_TYPES["01"],
  SAR_DOCUMENT_TYPES["02"],
  SAR_DOCUMENT_TYPES["03"],
  SAR_DOCUMENT_TYPES["04"],
  SAR_DOCUMENT_TYPES["05"],
  SAR_DOCUMENT_TYPES["06"],
  SAR_DOCUMENT_TYPES["07"],
  SAR_DOCUMENT_TYPES["08"],
  SAR_DOCUMENT_TYPES["09"],
  SAR_DOCUMENT_TYPES["10"],
];

export function isKnownDocumentTypeCode(code: string): code is SarDocumentTypeCode {
  return Object.prototype.hasOwnProperty.call(SAR_DOCUMENT_TYPES, code);
}

export function getDocumentTypeDefinition(code: string): SarDocumentTypeDefinition | undefined {
  if (!isKnownDocumentTypeCode(code)) {
    return undefined;
  }
  return SAR_DOCUMENT_TYPES[code];
}

/**
 * Verifica si un código de tipo de documento puede emitirse en Aria.
 * Bloquea explícitamente 04 (Recibo por Honorarios) y 06 (Constancia de Donación)
 * según el Acuerdo 739-2026.
 */
export function assertDocumentTypeAllowedForEmission(
  code: string,
  field = "documentTypeCode",
): EmittableDocumentTypeCode {
  const def = getDocumentTypeDefinition(code);
  if (!def) {
    throw new DomainError(
      "DOCUMENT_TYPE_NOT_IMPLEMENTED",
      `Tipo de documento fiscal desconocido: "${code}".`,
      { field },
    );
  }
  if (def.forbiddenVirtualOfficeOnly) {
    throw new DomainError(
      "DOCUMENT_TYPE_FORBIDDEN_VIRTUAL_OFFICE",
      VIRTUAL_OFFICE_ONLY_ERROR_MESSAGE,
      { field },
    );
  }
  if (!def.allowedInMvp) {
    throw new DomainError(
      "DOCUMENT_TYPE_NOT_IMPLEMENTED",
      `El documento "${def.name}" (${def.code}) no está habilitado para emisión en este MVP.`,
      { field },
    );
  }
  return def.code as EmittableDocumentTypeCode;
}
