import { Clock, SystemClock } from "@/application/ports/clock";
import { cancelInvoiceSchema } from "@/application/dto/schemas";
import { DomainError } from "@/domain/sar/errors";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";
import { createFiscalEmitter, resolveFiscalMode } from "@/infrastructure/fiscal/fiscal-emitter";
import { PrismaCaiAllocator } from "@/infrastructure/fiscal/prisma-cai-allocator";

export async function cancelInvoiceUseCase(
  rawInput: { invoiceId: string; userId: string; reason: string },
  clock: Clock = new SystemClock(),
) {
  const input = cancelInvoiceSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({
      where: { id: input.invoiceId },
      include: {
        emissionPoint: {
          include: { establishment: { include: { company: true } } },
        },
        creditNotes: true,
        debitNotes: true,
      },
    });
    if (!invoice) {
      throw new DomainError("VALIDATION_ERROR", "Factura no encontrada.");
    }

    if (invoice.creditNotes.length > 0 || invoice.debitNotes.length > 0) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Esta factura ya tiene notas de crédito o débito vinculadas; realice el ajuste mediante nota de crédito.",
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    if (!actor) {
      throw new DomainError("VALIDATION_ERROR", "Usuario no encontrado.");
    }

    const company = invoice.emissionPoint.establishment.company;
    const emitter = createFiscalEmitter({
      mode: resolveFiscalMode(company.fiscalMode),
      caiAllocator: new PrismaCaiAllocator(tx),
      clock,
    });

    const cancellation = await emitter.cancel(
      {
        id: invoice.id,
        documentTypeCode: "01",
        documentNumber: invoice.documentNumber,
        correlative: invoice.correlative,
        cai: invoice.caiSnapshot,
        status: invoice.status === "ANULADA" ? "ANULADA" : "EMITIDA",
        issuedAtIso: invoice.issuedAt.toISOString(),
        issuerRtn: invoice.issuerRtn,
        issuerLegalName: invoice.issuerLegalName,
      },
      input.reason,
    );

    const cancelledAt = new Date(cancellation.cancelledAtIso);

    // Anular conserva el documento y el correlativo (nunca borra)
    const updated = await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        status: "ANULADA",
        cancelledAt,
        cancellationReason: cancellation.reason,
        cancelledByUserId: actor.id,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "INVOICE_CANCELLED",
      entityType: "Invoice",
      entityId: updated.id,
      payload: {
        documentNumber: updated.documentNumber,
        cai: updated.caiSnapshot,
        correlativePreserved: true,
        reason: cancellation.reason,
      },
      createdAt: cancelledAt,
      actorUserId: actor.id,
      actorName: actor.name,
    });

    return updated;
  });
}
