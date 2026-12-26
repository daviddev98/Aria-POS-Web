import { FiscalDocumentStatus } from "./credit-debit-notes";
import { DomainError } from "./errors";

export interface CancellableDocument {
  id: string;
  documentTypeCode: "01" | "07" | "08";
  documentNumber: string;
  correlative: number;
  cai: string;
  status: FiscalDocumentStatus;
}

export interface CancellationDecision {
  documentId: string;
  documentNumber: string;
  correlativePreserved: true;
  newStatus: "ANULADA";
  reason: string;
  cancelledAtIso: string;
}

/**
 * Reglas de anulación (Acuerdo 481-2017, art. 41):
 * - Anular NO borra el documento ni libera el correlativo.
 * - Exige motivo obligatorio.
 * - Un documento ya anulado no puede anularse nuevamente.
 */
export function validateAndPrepareCancellation(
  doc: CancellableDocument,
  reason: string,
  cancelledAt: Date,
): CancellationDecision {
  if (doc.status === "ANULADA") {
    throw new DomainError(
      "DOCUMENT_ALREADY_CANCELLED",
      `El documento ${doc.documentNumber} ya se encuentra anulado.`,
      { field: "documentId" },
    );
  }

  const trimmedReason = reason.trim();
  if (trimmedReason.length < 3) {
    throw new DomainError(
      "CANCELLATION_REASON_REQUIRED",
      "Debe indicar un motivo de anulación de al menos 3 caracteres.",
      { field: "reason" },
    );
  }

  return {
    documentId: doc.id,
    documentNumber: doc.documentNumber,
    correlativePreserved: true,
    newStatus: "ANULADA",
    reason: trimmedReason,
    cancelledAtIso: cancelledAt.toISOString(),
  };
}
