import { Clock, SystemClock } from "@/application/ports/clock";
import { emitCreditNoteSchema, emitDebitNoteSchema } from "@/application/dto/schemas";
import { restockMilliUnits } from "@/domain/inventory/stock";
import { amountInWordsLempiras } from "@/domain/sar/amount-in-words";
import { assertValidCreditNote, assertValidDebitNote } from "@/domain/sar/credit-debit-notes";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { DomainError } from "@/domain/sar/errors";
import { calculateInvoiceTotals } from "@/domain/sar/invoice-calculator";
import { sumMoney } from "@/domain/sar/money";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";
import { createFiscalEmitter, resolveFiscalMode } from "@/infrastructure/fiscal/fiscal-emitter";
import { PrismaCaiAllocator } from "@/infrastructure/fiscal/prisma-cai-allocator";
import { z } from "zod";

export async function emitCreditNoteUseCase(
  rawInput: z.infer<typeof emitCreditNoteSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = emitCreditNoteSchema.parse(rawInput);

  const calculated = calculateInvoiceTotals(
    input.lines.map((l) => ({
      productId: l.productId ?? undefined,
      description: l.description,
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      taxTreatment: l.taxTreatment,
      priceIncludesIsv: l.priceIncludesIsv,
    })),
    0,
  );
  const amountInWords = amountInWordsLempiras(calculated.totals.totalCents);

  return prisma.$transaction(async (tx) => {
    const origin = await tx.invoice.findUnique({
      where: { id: input.originInvoiceId },
      include: {
        creditNotes: { where: { status: "EMITIDA" } },
        emissionPoint: {
          include: { establishment: { include: { company: true } } },
        },
      },
    });
    if (!origin) {
      throw new DomainError("VALIDATION_ERROR", "Factura origen no encontrada.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    if (!actor) {
      throw new DomainError("VALIDATION_ERROR", "Usuario emisor no encontrado.");
    }

    const company = origin.emissionPoint.establishment.company;
    const caiAllocator = new PrismaCaiAllocator(tx);
    const activeAuth = await caiAllocator.findActiveAuthorization(origin.emissionPointId, "07");
    const now = clock.now();

    const existingCreditTotal = sumMoney(origin.creditNotes.map((cn) => cn.totalCents));

    assertValidCreditNote({
      originInvoice: {
        id: origin.id,
        documentNumber: origin.documentNumber,
        cai: origin.caiSnapshot,
        issueDate: origin.issueDateHonduras,
        status: origin.status === "ANULADA" ? "ANULADA" : "EMITIDA",
        totalCents: origin.totalCents,
        customerName: origin.customerNameSnapshot,
        customerRtn: origin.customerRtnSnapshot,
      },
      existingCreditNotesTotalCents: existingCreditTotal,
      noteTotalCents: calculated.totals.totalCents,
      reason: input.reason,
      emissionDate: now,
      caiAuthorization: activeAuth,
    });

    const emitter = createFiscalEmitter({
      mode: resolveFiscalMode(company.fiscalMode),
      caiAllocator,
      clock,
    });

    const emission = await emitter.issue({
      documentTypeCode: "07",
      emissionPointId: origin.emissionPointId,
      company: {
        rtn: company.rtn,
        legalName: company.legalName,
        tradeName: company.tradeName,
        headquartersAddress: company.headquartersAddress,
        establishmentCode: origin.emissionPoint.establishment.code,
        establishmentAddress: origin.emissionPoint.establishment.address,
        emissionPointCode: origin.emissionPoint.code,
        phone: company.phone,
        email: company.email,
        emissionModality: company.emissionModality === "IMPRENTA" ? "IMPRENTA" : "AUTOIMPRESOR",
      },
      customer: {
        customerType:
          origin.customerTypeSnapshot === "OBLIGADO_TRIBUTARIO"
            ? "OBLIGADO_TRIBUTARIO"
            : origin.customerTypeSnapshot === "EXONERADO"
              ? "EXONERADO"
              : "CONSUMIDOR_FINAL",
        name: origin.customerNameSnapshot,
        rtn: origin.customerRtnSnapshot,
      },
      lines: calculated.lines,
      totals: calculated.totals,
      amountInWords,
      currency: origin.currency,
      hasElectronicPayment: false,
      originReference: {
        documentNumber: origin.documentNumber,
        cai: origin.caiSnapshot,
        issueDateIso: origin.issueDateHonduras,
        reason: input.reason,
      },
    });

    // Reingresar inventario si corresponde devolución física
    if (input.restockInventory) {
      for (const line of calculated.lines) {
        if (!line.productId) continue;
        const product = await tx.product.findUnique({ where: { id: line.productId } });
        if (!product) continue;
        const nextStock = restockMilliUnits(product.stockMilliUnits, line.quantity);
        await tx.product.update({
          where: { id: product.id },
          data: { stockMilliUnits: nextStock },
        });
      }
    }

    const issuedAt = new Date(emission.issuedAtIso);
    const creditNote = await tx.creditNote.create({
      data: {
        documentTypeCode: "07",
        documentNumber: emission.documentNumber,
        correlative: emission.correlative,
        status: "EMITIDA",
        issuedAt,
        issueDateHonduras: formatIsoCalendarDate(issuedAt),
        originInvoiceId: origin.id,
        originDocumentNumber: origin.documentNumber,
        originCai: origin.caiSnapshot,
        originIssueDate: origin.issueDateHonduras,
        caiAuthorizationId: emission.caiAuthorizationId,
        caiSnapshot: emission.cai,
        caiRangeStartFormatted: emission.rangeStartFormatted,
        caiRangeEndFormatted: emission.rangeEndFormatted,
        caiExpirationDate: emission.expirationDateIso,
        customerNameSnapshot: origin.customerNameSnapshot,
        customerRtnSnapshot: origin.customerRtnSnapshot,
        receiverName: input.receiverName ?? null,
        receiverId: input.receiverId ?? null,
        reason: input.reason,
        restockInventory: input.restockInventory,
        subtotalCents: calculated.totals.subtotalCents,
        exoneratedAmountCents: calculated.totals.exoneratedAmountCents,
        exemptAmountCents: calculated.totals.exemptAmountCents,
        zeroRateAmountCents: calculated.totals.zeroRateAmountCents,
        taxableBase15Cents: calculated.totals.taxableBase15Cents,
        taxableBase18Cents: calculated.totals.taxableBase18Cents,
        isv15Cents: calculated.totals.isv15Cents,
        isv18Cents: calculated.totals.isv18Cents,
        totalTaxCents: calculated.totals.totalTaxCents,
        totalCents: calculated.totals.totalCents,
        amountInWords,
        userId: actor.id,
        isDemo: company.isDemoMode,
        lines: {
          create: calculated.lines.map((line) => ({
            productId: line.productId ?? null,
            description: line.description,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            taxTreatment: line.taxTreatment,
            priceIncludesIsv: line.priceIncludesIsv,
            netBaseCents: line.netBaseCents,
            lineIsvCents: line.lineIsvCents,
            lineTotalCents: line.lineTotalCents,
          })),
        },
      },
      include: { lines: true },
    });

    await appendAuditEntry(tx, {
      eventType: "CREDIT_NOTE_ISSUED",
      entityType: "CreditNote",
      entityId: creditNote.id,
      payload: {
        documentNumber: creditNote.documentNumber,
        originDocumentNumber: origin.documentNumber,
        totalCents: creditNote.totalCents,
        reason: creditNote.reason,
        restockInventory: creditNote.restockInventory,
      },
      createdAt: issuedAt,
      actorUserId: actor.id,
      actorName: actor.name,
    });

    return creditNote;
  });
}

export async function emitDebitNoteUseCase(
  rawInput: z.infer<typeof emitDebitNoteSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = emitDebitNoteSchema.parse(rawInput);

  const calculated = calculateInvoiceTotals(
    input.lines.map((l) => ({
      productId: l.productId ?? undefined,
      description: l.description,
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      taxTreatment: l.taxTreatment,
      priceIncludesIsv: l.priceIncludesIsv,
    })),
    0,
  );
  const amountInWords = amountInWordsLempiras(calculated.totals.totalCents);

  return prisma.$transaction(async (tx) => {
    const origin = await tx.invoice.findUnique({
      where: { id: input.originInvoiceId },
      include: {
        emissionPoint: {
          include: { establishment: { include: { company: true } } },
        },
      },
    });
    if (!origin) {
      throw new DomainError("VALIDATION_ERROR", "Factura origen no encontrada.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    if (!actor) {
      throw new DomainError("VALIDATION_ERROR", "Usuario emisor no encontrado.");
    }

    const company = origin.emissionPoint.establishment.company;
    const caiAllocator = new PrismaCaiAllocator(tx);
    const activeAuth = await caiAllocator.findActiveAuthorization(origin.emissionPointId, "08");
    const now = clock.now();

    assertValidDebitNote({
      originInvoice: {
        id: origin.id,
        documentNumber: origin.documentNumber,
        cai: origin.caiSnapshot,
        issueDate: origin.issueDateHonduras,
        status: origin.status === "ANULADA" ? "ANULADA" : "EMITIDA",
        totalCents: origin.totalCents,
        customerName: origin.customerNameSnapshot,
        customerRtn: origin.customerRtnSnapshot,
      },
      noteTotalCents: calculated.totals.totalCents,
      reason: input.reason,
      emissionDate: now,
      caiAuthorization: activeAuth,
    });

    const emitter = createFiscalEmitter({
      mode: resolveFiscalMode(company.fiscalMode),
      caiAllocator,
      clock,
    });

    const emission = await emitter.issue({
      documentTypeCode: "08",
      emissionPointId: origin.emissionPointId,
      company: {
        rtn: company.rtn,
        legalName: company.legalName,
        tradeName: company.tradeName,
        headquartersAddress: company.headquartersAddress,
        establishmentCode: origin.emissionPoint.establishment.code,
        establishmentAddress: origin.emissionPoint.establishment.address,
        emissionPointCode: origin.emissionPoint.code,
        phone: company.phone,
        email: company.email,
        emissionModality: company.emissionModality === "IMPRENTA" ? "IMPRENTA" : "AUTOIMPRESOR",
      },
      customer: {
        customerType:
          origin.customerTypeSnapshot === "OBLIGADO_TRIBUTARIO"
            ? "OBLIGADO_TRIBUTARIO"
            : origin.customerTypeSnapshot === "EXONERADO"
              ? "EXONERADO"
              : "CONSUMIDOR_FINAL",
        name: origin.customerNameSnapshot,
        rtn: origin.customerRtnSnapshot,
      },
      lines: calculated.lines,
      totals: calculated.totals,
      amountInWords,
      currency: origin.currency,
      hasElectronicPayment: false,
      originReference: {
        documentNumber: origin.documentNumber,
        cai: origin.caiSnapshot,
        issueDateIso: origin.issueDateHonduras,
        reason: input.reason,
      },
    });

    const issuedAt = new Date(emission.issuedAtIso);
    const debitNote = await tx.debitNote.create({
      data: {
        documentTypeCode: "08",
        documentNumber: emission.documentNumber,
        correlative: emission.correlative,
        status: "EMITIDA",
        issuedAt,
        issueDateHonduras: formatIsoCalendarDate(issuedAt),
        originInvoiceId: origin.id,
        originDocumentNumber: origin.documentNumber,
        originCai: origin.caiSnapshot,
        originIssueDate: origin.issueDateHonduras,
        caiAuthorizationId: emission.caiAuthorizationId,
        caiSnapshot: emission.cai,
        caiRangeStartFormatted: emission.rangeStartFormatted,
        caiRangeEndFormatted: emission.rangeEndFormatted,
        caiExpirationDate: emission.expirationDateIso,
        customerNameSnapshot: origin.customerNameSnapshot,
        customerRtnSnapshot: origin.customerRtnSnapshot,
        reason: input.reason,
        subtotalCents: calculated.totals.subtotalCents,
        exoneratedAmountCents: calculated.totals.exoneratedAmountCents,
        exemptAmountCents: calculated.totals.exemptAmountCents,
        zeroRateAmountCents: calculated.totals.zeroRateAmountCents,
        taxableBase15Cents: calculated.totals.taxableBase15Cents,
        taxableBase18Cents: calculated.totals.taxableBase18Cents,
        isv15Cents: calculated.totals.isv15Cents,
        isv18Cents: calculated.totals.isv18Cents,
        totalTaxCents: calculated.totals.totalTaxCents,
        totalCents: calculated.totals.totalCents,
        amountInWords,
        userId: actor.id,
        isDemo: company.isDemoMode,
        lines: {
          create: calculated.lines.map((line) => ({
            productId: line.productId ?? null,
            description: line.description,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            taxTreatment: line.taxTreatment,
            priceIncludesIsv: line.priceIncludesIsv,
            netBaseCents: line.netBaseCents,
            lineIsvCents: line.lineIsvCents,
            lineTotalCents: line.lineTotalCents,
          })),
        },
      },
      include: { lines: true },
    });

    await appendAuditEntry(tx, {
      eventType: "DEBIT_NOTE_ISSUED",
      entityType: "DebitNote",
      entityId: debitNote.id,
      payload: {
        documentNumber: debitNote.documentNumber,
        originDocumentNumber: origin.documentNumber,
        totalCents: debitNote.totalCents,
        reason: debitNote.reason,
      },
      createdAt: issuedAt,
      actorUserId: actor.id,
      actorName: actor.name,
    });

    return debitNote;
  });
}
