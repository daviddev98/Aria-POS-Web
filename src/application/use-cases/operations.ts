import { Clock, SystemClock } from "@/application/ports/clock";
import {
  assignProductBarcodeSchema,
  cashMovementSchema,
  closeCashSessionSchema,
  createCaiAuthorizationSchema,
  createCustomerSchema,
  createPayableSchema,
  createPurchaseSchema,
  openCashSessionSchema,
  recordPayablePaymentSchema,
  recordReceivablePaymentSchema,
  updateFiscalConfigSchema,
} from "@/application/dto/schemas";
import { parseProductBarcode } from "@/domain/inventory/barcode";
import { calculateCashCloseSummary, calculateCashCountCents } from "@/domain/sales/cash-session";
import {
  allocatePaymentToInstallments,
  applyPayablePayment,
  generateInstallmentSchedule,
} from "@/domain/sales/payables";
import { applyReceivablePayment } from "@/domain/sales/receivables";
import { parseCai } from "@/domain/sar/cai";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { parseDocumentNumber } from "@/domain/sar/document-number";
import { assertDocumentTypeAllowedForEmission } from "@/domain/sar/document-types";
import { DomainError } from "@/domain/sar/errors";
import { addMoney, sumMoney } from "@/domain/sar/money";
import { parseRtn } from "@/domain/sar/rtn";
import { calculateIsvForBase } from "@/domain/sar/tax";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";
import { z } from "zod";

export async function createCaiAuthorizationUseCase(
  rawInput: z.infer<typeof createCaiAuthorizationSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createCaiAuthorizationSchema.parse(rawInput);
  // Bloquea 04 y 06 con el mensaje regulatorio del Acuerdo 739-2026
  const docType = assertDocumentTypeAllowedForEmission(input.documentTypeCode);
  const normalizedCai = parseCai(input.cai);

  if (input.rangeEnd < input.rangeStart) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El rango final debe ser mayor o igual al rango inicial.",
      { field: "rangeEnd" },
    );
  }

  return prisma.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { id: input.userId } });

    if (input.activateImmediately) {
      await tx.caiAuthorization.updateMany({
        where: {
          emissionPointId: input.emissionPointId,
          documentTypeCode: docType,
          isActive: true,
        },
        data: { isActive: false },
      });
    }

    const created = await tx.caiAuthorization.create({
      data: {
        emissionPointId: input.emissionPointId,
        documentTypeCode: docType,
        cai: normalizedCai,
        rangeStart: input.rangeStart,
        rangeEnd: input.rangeEnd,
        nextCorrelative: input.rangeStart,
        expirationDate: input.expirationDate,
        isActive: input.activateImmediately,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "CAI_CREATED",
      entityType: "CaiAuthorization",
      entityId: created.id,
      payload: {
        cai: created.cai,
        documentTypeCode: created.documentTypeCode,
        rangeStart: created.rangeStart,
        rangeEnd: created.rangeEnd,
        expirationDate: created.expirationDate,
        isActive: created.isActive,
      },
      createdAt: clock.now(),
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function toggleCaiAuthorizationActiveUseCase(
  input: { caiId: string; userId: string; activate: boolean },
  clock: Clock = new SystemClock(),
) {
  return prisma.$transaction(async (tx) => {
    const target = await tx.caiAuthorization.findUnique({ where: { id: input.caiId } });
    if (!target) {
      throw new DomainError("CAI_NOT_FOUND", "Autorización CAI no encontrada.");
    }
    const actor = await tx.user.findUnique({ where: { id: input.userId } });

    if (input.activate) {
      await tx.caiAuthorization.updateMany({
        where: {
          emissionPointId: target.emissionPointId,
          documentTypeCode: target.documentTypeCode,
          isActive: true,
        },
        data: { isActive: false },
      });
    }

    const updated = await tx.caiAuthorization.update({
      where: { id: target.id },
      data: { isActive: input.activate },
    });

    await appendAuditEntry(tx, {
      eventType: "CAI_UPDATED",
      entityType: "CaiAuthorization",
      entityId: updated.id,
      payload: {
        cai: updated.cai,
        documentTypeCode: updated.documentTypeCode,
        isActive: updated.isActive,
      },
      createdAt: clock.now(),
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function openCashSessionUseCase(
  rawInput: z.infer<typeof openCashSessionSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = openCashSessionSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.cashSession.findFirst({
      where: { emissionPointId: input.emissionPointId, status: "ABIERTA" },
    });
    if (existing) {
      throw new DomainError(
        "CASH_SESSION_ALREADY_OPEN",
        "Ya existe un turno de caja abierto en este punto de emisión.",
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();
    const session = await tx.cashSession.create({
      data: {
        userId: input.userId,
        emissionPointId: input.emissionPointId,
        openingFundCents: input.openingFundCents,
        openedAt: now,
        status: "ABIERTA",
        notes: input.notes ?? null,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "CASH_SESSION_OPENED",
      entityType: "CashSession",
      entityId: session.id,
      payload: { openingFundCents: session.openingFundCents },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return session;
  });
}

export async function recordCashMovementUseCase(
  rawInput: z.infer<typeof cashMovementSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = cashMovementSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const session = await tx.cashSession.findUnique({ where: { id: input.cashSessionId } });
    if (!session || session.status !== "ABIERTA") {
      throw new DomainError("CASH_SESSION_CLOSED", "El turno de caja no está abierto.");
    }
    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const movement = await tx.cashMovement.create({
      data: {
        cashSessionId: session.id,
        userId: input.userId,
        type: input.type,
        amountCents: input.amountCents,
        reason: input.reason,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "CASH_MOVEMENT_RECORDED",
      entityType: "CashMovement",
      entityId: movement.id,
      payload: {
        cashSessionId: session.id,
        type: movement.type,
        amountCents: movement.amountCents,
        reason: movement.reason,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return movement;
  });
}

export async function closeCashSessionUseCase(
  rawInput: z.infer<typeof closeCashSessionSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = closeCashSessionSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const session = await tx.cashSession.findUnique({
      where: { id: input.cashSessionId },
      include: {
        invoices: { where: { status: "EMITIDA" }, include: { payments: true } },
        movements: true,
        receivablePayments: { where: { method: "EFECTIVO" } },
      },
    });

    if (!session || session.status !== "ABIERTA") {
      throw new DomainError("CASH_SESSION_CLOSED", "El turno de caja ya se encuentra cerrado.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });

    const cashFromInvoices = sumMoney(
      session.invoices.map((inv) => {
        const cashPaid = sumMoney(
          inv.payments.filter((p) => p.method === "EFECTIVO").map((p) => p.amountCents),
        );
        return Math.max(0, cashPaid - inv.changeCents);
      }),
    );
    const cashFromReceivables = sumMoney(session.receivablePayments.map((rp) => rp.amountCents));
    const cashSalesNetCents = addMoney(cashFromInvoices, cashFromReceivables);

    const cashInCents = sumMoney(
      session.movements.filter((m) => m.type === "INGRESO").map((m) => m.amountCents),
    );
    const cashOutCents = sumMoney(
      session.movements.filter((m) => m.type === "RETIRO").map((m) => m.amountCents),
    );

    const countedCashCents = calculateCashCountCents(input.denominations);
    const summary = calculateCashCloseSummary({
      openingFundCents: session.openingFundCents,
      cashSalesNetCents,
      cashRefundsCents: 0,
      cashInCents,
      cashOutCents,
      countedCashCents,
    });

    const now = clock.now();
    const closed = await tx.cashSession.update({
      where: { id: session.id },
      data: {
        status: "CERRADA",
        closedAt: now,
        expectedCashCents: summary.expectedCashCents,
        countedCashCents: summary.countedCashCents,
        differenceCents: summary.differenceCents,
        closeStatus: summary.status,
        denominationsJson: JSON.stringify(input.denominations),
        notes: input.notes ?? session.notes,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "CASH_SESSION_CLOSED",
      entityType: "CashSession",
      entityId: closed.id,
      payload: {
        openingFundCents: session.openingFundCents,
        expectedCashCents: summary.expectedCashCents,
        countedCashCents: summary.countedCashCents,
        differenceCents: summary.differenceCents,
        closeStatus: summary.status,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return closed;
  });
}

export async function recordReceivablePaymentUseCase(
  rawInput: z.infer<typeof recordReceivablePaymentSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = recordReceivablePaymentSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const rec = await tx.receivable.findUnique({
      where: { id: input.receivableId },
      include: { invoice: true, customer: true },
    });
    if (!rec) {
      throw new DomainError("VALIDATION_ERROR", "Cuenta por cobrar no encontrada.");
    }

    const balance = rec.originalAmountCents - rec.paidAmountCents;
    const nextBalance = applyReceivablePayment(balance, input.amountCents);
    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const payment = await tx.receivablePayment.create({
      data: {
        receivableId: rec.id,
        amountCents: input.amountCents,
        method: input.method,
        reference: input.reference ?? null,
        paidAt: now,
        userId: input.userId,
        cashSessionId: input.cashSessionId ?? null,
      },
    });

    await tx.receivable.update({
      where: { id: rec.id },
      data: { paidAmountCents: rec.paidAmountCents + input.amountCents },
    });

    if (input.bankAccountId && input.method !== "EFECTIVO") {
      const bankAcc = await tx.bankAccount.findUnique({ where: { id: input.bankAccountId } });
      if (!bankAcc || !bankAcc.isActive) {
        throw new DomainError(
          "BANK_ACCOUNT_INACTIVE",
          "La cuenta bancaria seleccionada no está disponible.",
        );
      }
      await tx.bankTransaction.create({
        data: {
          bankAccountId: bankAcc.id,
          transactionDate: formatIsoCalendarDate(now),
          direction: "INGRESO",
          category: "COBRO_CLIENTE",
          paymentInstrument: input.method === "TARJETA" ? "TARJETA_POS" : "TRANSFERENCIA",
          reference: input.reference ?? rec.invoice.documentNumber,
          counterparty: rec.customer.name,
          description: `Cobro factura ${rec.invoice.documentNumber} (${rec.customer.name})`,
          amountCents: input.amountCents,
          counterpartAccountCode: "1103",
          isReconciled: false,
          status: "ACTIVA",
          receivablePaymentId: payment.id,
          userId: input.userId,
          createdAt: now,
        },
      });
    }

    await appendAuditEntry(tx, {
      eventType: "RECEIVABLE_PAYMENT_RECORDED",
      entityType: "Receivable",
      entityId: rec.id,
      payload: {
        invoiceNumber: rec.invoice.documentNumber,
        customerName: rec.customer.name,
        amountCents: input.amountCents,
        method: input.method,
        remainingBalanceCents: nextBalance,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return payment;
  });
}

export async function createPurchaseUseCase(
  rawInput: z.infer<typeof createPurchaseSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createPurchaseSchema.parse(rawInput);
  const normalizedRtn = parseRtn(input.supplierRtn, "supplierRtn");

  let normalizedCai: string | null = null;
  let normalizedDocNumber = input.documentNumber.trim();

  if (input.documentClass === "FA") {
    if (!input.cai) {
      throw new DomainError("INVALID_CAI", "El CAI del proveedor es obligatorio para FA-Factura.", {
        field: "cai",
      });
    }
    normalizedCai = parseCai(input.cai, undefined, "cai");
    normalizedDocNumber = parseDocumentNumber(input.documentNumber, "documentNumber").formatted;
  }

  const isv15Cents = calculateIsvForBase(input.taxableBase15Cents, 15);
  const isv18Cents = calculateIsvForBase(input.taxableBase18Cents, 18);
  const totalCents = sumMoney([
    input.exemptAmountCents,
    input.exoneratedAmountCents,
    input.taxableBase15Cents,
    input.taxableBase18Cents,
    isv15Cents,
    isv18Cents,
  ]);

  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.upsert({
      where: { rtn: normalizedRtn },
      update: { name: input.supplierName },
      create: { rtn: normalizedRtn, name: input.supplierName },
    });

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const purchase = await tx.purchase.create({
      data: {
        supplierId: supplier.id,
        documentClass: input.documentClass,
        cai: normalizedCai,
        documentNumber: normalizedDocNumber,
        issueDate: input.issueDate,
        accountingDate: input.accountingDate,
        oceNumber: input.oceNumber ?? null,
        resolutionNumber: input.resolutionNumber ?? null,
        exemptAmountCents: input.exemptAmountCents,
        exoneratedAmountCents: input.exoneratedAmountCents,
        taxableBase15Cents: input.taxableBase15Cents,
        taxableBase18Cents: input.taxableBase18Cents,
        isv15Cents,
        isv18Cents,
        totalCents,
        costAmountCents: input.costAmountCents,
        expenseAmountCents: input.expenseAmountCents,
        nonDeductibleAmountCents: input.nonDeductibleAmountCents,
        notes: input.notes ?? null,
        userId: input.userId,
        createdAt: now,
      },
      include: { supplier: true },
    });

    await appendAuditEntry(tx, {
      eventType: "PURCHASE_RECORDED",
      entityType: "Purchase",
      entityId: purchase.id,
      payload: {
        supplierRtn: supplier.rtn,
        documentClass: purchase.documentClass,
        documentNumber: purchase.documentNumber,
        totalCents: purchase.totalCents,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    if (input.isCreditPurchase && totalCents > 0) {
      const firstDueDate = input.dueDate ?? input.issueDate;
      const frequency = input.installmentFrequency ?? "MENSUAL";
      const installmentCount = input.installmentCount ?? 1;
      const schedule = generateInstallmentSchedule({
        totalAmountCents: totalCents,
        installmentCount,
        firstDueDate,
        frequency,
      });
      const finalDueDate = schedule[schedule.length - 1]!.dueDate;

      const payable = await tx.payable.create({
        data: {
          purchaseId: purchase.id,
          supplierId: supplier.id,
          payableType: "CREDITO",
          documentReference: purchase.documentNumber,
          description: input.notes ?? `Compra al crédito ${purchase.documentClass} ${purchase.documentNumber}`,
          originalAmountCents: totalCents,
          paidAmountCents: 0,
          installmentCount,
          installmentFrequency: frequency,
          interestRateBps: 0,
          issueDate: purchase.issueDate,
          dueDate: finalDueDate,
          notes: input.notes ?? null,
          createdAt: now,
          installments: {
            create: schedule.map((inst) => ({
              installmentNumber: inst.installmentNumber,
              dueDate: inst.dueDate,
              amountCents: inst.amountCents,
              paidAmountCents: 0,
            })),
          },
        },
      });

      await appendAuditEntry(tx, {
        eventType: "PAYABLE_CREATED",
        entityType: "Payable",
        entityId: payable.id,
        payload: {
          purchaseId: purchase.id,
          payableType: "CREDITO",
          supplierRtn: supplier.rtn,
          supplierName: supplier.name,
          documentReference: payable.documentReference,
          originalAmountCents: payable.originalAmountCents,
          installmentCount,
          dueDate: payable.dueDate,
        },
        createdAt: now,
        actorUserId: actor?.id ?? null,
        actorName: actor?.name ?? null,
      });
    }

    return purchase;
  });
}

export async function createPayableUseCase(
  rawInput: z.infer<typeof createPayableSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createPayableSchema.parse(rawInput);

  if (input.dueDate < input.issueDate) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "La fecha de vencimiento no puede ser anterior a la fecha de emisión.",
      { field: "dueDate" },
    );
  }

  const isCredit = input.payableType === "CREDITO";
  const installmentCount = isCredit ? input.installmentCount : 1;
  const frequency = isCredit ? (input.installmentFrequency ?? "MENSUAL") : null;
  const schedule = isCredit
    ? generateInstallmentSchedule({
        totalAmountCents: input.originalAmountCents,
        installmentCount,
        firstDueDate: input.dueDate,
        frequency: frequency!,
      })
    : [];
  const finalDueDate =
    isCredit && schedule.length > 0 ? schedule[schedule.length - 1]!.dueDate : input.dueDate;

  return prisma.$transaction(async (tx) => {
    let supplierId = input.supplierId ?? null;
    let supplierNameSnapshot = "";
    let supplierRtnSnapshot = "";

    if (supplierId) {
      const existingSupplier = await tx.supplier.findUnique({ where: { id: supplierId } });
      if (!existingSupplier) {
        throw new DomainError("VALIDATION_ERROR", "Proveedor seleccionado no encontrado.", {
          field: "supplierId",
        });
      }
      supplierNameSnapshot = existingSupplier.name;
      supplierRtnSnapshot = existingSupplier.rtn;
    } else {
      if (!input.supplierRtn || !input.supplierName || input.supplierName.trim().length < 2) {
        throw new DomainError(
          "VALIDATION_ERROR",
          "Seleccione un proveedor registrado o indique RTN (14 dígitos) y nombre del proveedor.",
          { field: "supplierRtn" },
        );
      }
      const normalizedRtn = parseRtn(input.supplierRtn, "supplierRtn");
      const upserted = await tx.supplier.upsert({
        where: { rtn: normalizedRtn },
        update: {
          name: input.supplierName.trim(),
          ...(input.supplierPhone ? { phone: input.supplierPhone.trim() } : {}),
        },
        create: {
          rtn: normalizedRtn,
          name: input.supplierName.trim(),
          phone: input.supplierPhone?.trim() || null,
        },
      });
      supplierId = upserted.id;
      supplierNameSnapshot = upserted.name;
      supplierRtnSnapshot = upserted.rtn;
    }

    if (input.purchaseId) {
      const existingForPurchase = await tx.payable.findUnique({
        where: { purchaseId: input.purchaseId },
      });
      if (existingForPurchase) {
        throw new DomainError(
          "PAYABLE_ALREADY_EXISTS",
          "Esta compra ya tiene una cuenta por pagar registrada.",
          { field: "purchaseId" },
        );
      }
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const payable = await tx.payable.create({
      data: {
        purchaseId: input.purchaseId ?? null,
        supplierId,
        payableType: input.payableType,
        documentReference: input.documentReference,
        description: input.description ?? null,
        originalAmountCents: input.originalAmountCents,
        paidAmountCents: 0,
        installmentCount,
        installmentFrequency: frequency,
        interestRateBps: isCredit ? input.interestRateBps : 0,
        issueDate: input.issueDate,
        dueDate: finalDueDate,
        notes: input.notes ?? null,
        createdAt: now,
        ...(schedule.length > 0
          ? {
              installments: {
                create: schedule.map((inst) => ({
                  installmentNumber: inst.installmentNumber,
                  dueDate: inst.dueDate,
                  amountCents: inst.amountCents,
                  paidAmountCents: 0,
                })),
              },
            }
          : {}),
      },
      include: { supplier: true, installments: true },
    });

    await appendAuditEntry(tx, {
      eventType: "PAYABLE_CREATED",
      entityType: "Payable",
      entityId: payable.id,
      payload: {
        payableType: payable.payableType,
        supplierRtn: supplierRtnSnapshot,
        supplierName: supplierNameSnapshot,
        documentReference: payable.documentReference,
        originalAmountCents: payable.originalAmountCents,
        installmentCount: payable.installmentCount,
        dueDate: payable.dueDate,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return payable;
  });
}

export async function recordPayablePaymentUseCase(
  rawInput: z.infer<typeof recordPayablePaymentSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = recordPayablePaymentSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const payable = await tx.payable.findUnique({
      where: { id: input.payableId },
      include: {
        supplier: true,
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    });
    if (!payable) {
      throw new DomainError("VALIDATION_ERROR", "Cuenta por pagar no encontrada.");
    }

    const balance = payable.originalAmountCents - payable.paidAmountCents;
    const nextBalance = applyPayablePayment(balance, input.amountCents);
    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const shouldDeductFromCash =
      input.method === "EFECTIVO" && input.deductFromCashSession && Boolean(input.cashSessionId);

    if (shouldDeductFromCash && input.cashSessionId) {
      const openSession = await tx.cashSession.findUnique({
        where: { id: input.cashSessionId },
      });
      if (!openSession || openSession.status !== "ABIERTA") {
        throw new DomainError(
          "CASH_SESSION_CLOSED",
          "El turno de caja seleccionado no está abierto para descontar el pago en efectivo.",
        );
      }

      await tx.cashMovement.create({
        data: {
          cashSessionId: openSession.id,
          userId: input.userId,
          type: "RETIRO",
          amountCents: input.amountCents,
          reason: `Pago a proveedor ${payable.supplier.name} (${payable.documentReference})`,
          createdAt: now,
        },
      });
    }

    // Asignar pago en orden FIFO sobre las cuotas si es una cuenta al crédito
    if (payable.installments.length > 0) {
      const allocations = allocatePaymentToInstallments(
        payable.installments.map((inst) => ({
          installmentNumber: inst.installmentNumber,
          dueDate: inst.dueDate,
          amountCents: inst.amountCents,
          paidAmountCents: inst.paidAmountCents,
        })),
        input.amountCents,
      );

      for (const alloc of allocations) {
        const targetInst = payable.installments.find(
          (i) => i.installmentNumber === alloc.installmentNumber,
        );
        if (targetInst) {
          await tx.payableInstallment.update({
            where: { id: targetInst.id },
            data: { paidAmountCents: alloc.newPaidAmountCents },
          });
        }
      }
    }

    const payment = await tx.payablePayment.create({
      data: {
        payableId: payable.id,
        amountCents: input.amountCents,
        method: input.method,
        reference: input.reference ?? null,
        notes: input.notes ?? null,
        paidAt: now,
        userId: input.userId,
        cashSessionId: shouldDeductFromCash ? (input.cashSessionId ?? null) : null,
      },
    });

    await tx.payable.update({
      where: { id: payable.id },
      data: { paidAmountCents: payable.paidAmountCents + input.amountCents },
    });

    if (input.bankAccountId && input.method !== "EFECTIVO") {
      const bankAcc = await tx.bankAccount.findUnique({ where: { id: input.bankAccountId } });
      if (!bankAcc || !bankAcc.isActive) {
        throw new DomainError(
          "BANK_ACCOUNT_INACTIVE",
          "La cuenta bancaria seleccionada no está disponible.",
        );
      }
      await tx.bankTransaction.create({
        data: {
          bankAccountId: bankAcc.id,
          transactionDate: formatIsoCalendarDate(now),
          direction: "EGRESO",
          category: "PAGO_PROVEEDOR",
          paymentInstrument:
            input.method === "CHEQUE"
              ? "CHEQUE"
              : input.method === "TARJETA"
                ? "TARJETA_POS"
                : "TRANSFERENCIA",
          reference: input.reference ?? payable.documentReference,
          counterparty: payable.supplier.name,
          description: `Pago CxP ${payable.documentReference} (${payable.supplier.name})`,
          amountCents: input.amountCents,
          counterpartAccountCode: "2101",
          isReconciled: false,
          status: "ACTIVA",
          payablePaymentId: payment.id,
          userId: input.userId,
          createdAt: now,
        },
      });
    }

    await appendAuditEntry(tx, {
      eventType: "PAYABLE_PAYMENT_RECORDED",
      entityType: "Payable",
      entityId: payable.id,
      payload: {
        payableType: payable.payableType,
        supplierName: payable.supplier.name,
        documentReference: payable.documentReference,
        amountCents: input.amountCents,
        method: input.method,
        reference: input.reference ?? null,
        deductedFromCashSession: shouldDeductFromCash,
        remainingBalanceCents: nextBalance,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return payment;
  });
}

export async function updateFiscalConfigUseCase(
  rawInput: z.infer<typeof updateFiscalConfigSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = updateFiscalConfigSchema.parse(rawInput);

  if (input.caiCritPercent >= input.caiWarnPercent) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El umbral rojo de rango debe ser menor que el umbral amarillo.",
      { field: "caiCritPercent" },
    );
  }
  if (input.caiCritDays >= input.caiWarnDays) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El umbral rojo de días debe ser menor que el umbral amarillo.",
      { field: "caiCritDays" },
    );
  }

  return prisma.$transaction(async (tx) => {
    const company = await tx.company.findFirstOrThrow();
    const actor = await tx.user.findUnique({ where: { id: input.userId } });

    const updated = await tx.company.update({
      where: { id: company.id },
      data: {
        fiscalMode: input.fiscalMode,
        consumerFinalThresholdCents: input.consumerFinalThresholdCents,
        caiWarnPercent: input.caiWarnPercent,
        caiCritPercent: input.caiCritPercent,
        caiWarnDays: input.caiWarnDays,
        caiCritDays: input.caiCritDays,
        emissionModality: input.emissionModality,
        printerName: input.printerName ?? null,
        printerRtn: input.printerRtn ?? null,
        printerCertificate: input.printerCertificate ?? null,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "FISCAL_CONFIG_UPDATED",
      entityType: "Company",
      entityId: updated.id,
      payload: {
        fiscalMode: updated.fiscalMode,
        consumerFinalThresholdCents: updated.consumerFinalThresholdCents,
        caiWarnPercent: updated.caiWarnPercent,
        caiCritPercent: updated.caiCritPercent,
        caiWarnDays: updated.caiWarnDays,
        caiCritDays: updated.caiCritDays,
        emissionModality: updated.emissionModality,
      },
      createdAt: clock.now(),
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function createCustomerUseCase(rawInput: z.infer<typeof createCustomerSchema>) {
  const input = createCustomerSchema.parse(rawInput);
  const normalizedRtn =
    input.rtn && input.rtn.trim().length > 0 ? parseRtn(input.rtn, "rtn") : null;

  if (input.customerType === "OBLIGADO_TRIBUTARIO" && !normalizedRtn) {
    throw new DomainError(
      "MISSING_CUSTOMER_RTN",
      "Un obligado tributario debe tener un RTN válido de 14 dígitos.",
      { field: "rtn" },
    );
  }

  return prisma.customer.create({
    data: {
      customerType: input.customerType,
      name: input.name,
      rtn: normalizedRtn,
      idType: input.idType ?? null,
      idNumber: input.idNumber ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      address: input.address ?? null,
      exemptPurchaseOrderNumber: input.exemptPurchaseOrderNumber ?? null,
      exoneratedRegistryCertificate: input.exoneratedRegistryCertificate ?? null,
      sagRegistryNumber: input.sagRegistryNumber ?? null,
      creditLimitCents: input.creditLimitCents,
      creditDays: input.creditDays,
    },
  });
}

export async function assignProductBarcodeUseCase(
  rawInput: z.infer<typeof assignProductBarcodeSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = assignProductBarcodeSchema.parse(rawInput);
  const normalizedBarcode = parseProductBarcode(input.barcode);

  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: input.productId } });
    if (!product) {
      throw new DomainError("VALIDATION_ERROR", "Producto no encontrado.");
    }

    const collision = await tx.product.findUnique({ where: { barcode: normalizedBarcode } });
    if (collision && collision.id !== product.id) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `El código de barras "${normalizedBarcode}" ya está asignado a "${collision.name}".`,
        { field: "barcode" },
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const updated = await tx.product.update({
      where: { id: product.id },
      data: { barcode: normalizedBarcode },
    });

    await appendAuditEntry(tx, {
      eventType: "PRODUCT_BARCODE_UPDATED",
      entityType: "Product",
      entityId: updated.id,
      payload: {
        sku: updated.sku,
        name: updated.name,
        barcode: updated.barcode,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}
