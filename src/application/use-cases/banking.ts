import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Clock, SystemClock } from "@/application/ports/clock";
import {
  createBankAccountSchema,
  recordBankTransactionSchema,
  saveBankReconciliationSchema,
  toggleBankAccountActiveSchema,
  toggleBankTransactionReconciledSchema,
  transferBetweenBankAccountsSchema,
  voidBankTransactionSchema,
} from "@/application/dto/schemas";
import {
  BankAccountType,
  BankPaymentInstrument,
  BankTransactionCategory,
  BankTransactionInput,
  calculateBankReconciliation,
  computeBankLedger,
  exportBankLedgerCsv,
  validateBankCategoryDirection,
} from "@/domain/accounting/banking";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { DomainError } from "@/domain/sar/errors";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";

function toDomainTx(tx: {
  id: string;
  transactionDate: string;
  direction: string;
  category: string;
  paymentInstrument: string;
  reference: string | null;
  counterparty: string | null;
  description: string;
  amountCents: number;
  counterpartAccountCode: string;
  isReconciled: boolean;
  reconciledDate: string | null;
  status: string;
  createdAt: Date;
}): BankTransactionInput {
  return {
    id: tx.id,
    transactionDate: tx.transactionDate,
    direction: tx.direction === "INGRESO" ? "INGRESO" : "EGRESO",
    category: tx.category as BankTransactionCategory,
    paymentInstrument: tx.paymentInstrument as BankPaymentInstrument,
    reference: tx.reference,
    counterparty: tx.counterparty,
    description: tx.description,
    amountCents: tx.amountCents,
    counterpartAccountCode: tx.counterpartAccountCode,
    isReconciled: tx.isReconciled,
    reconciledDate: tx.reconciledDate,
    status: tx.status === "ANULADA" ? "ANULADA" : "ACTIVA",
    createdAtIso: tx.createdAt.toISOString(),
  };
}

export async function createBankAccountUseCase(
  rawInput: z.infer<typeof createBankAccountSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createBankAccountSchema.parse(rawInput);
  const normalizedCode = input.accountCode.toUpperCase();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.bankAccount.findUnique({
      where: { accountCode: normalizedCode },
    });
    if (existing) {
      throw new DomainError(
        "INVALID_BANK_TRANSACTION",
        `Ya existe una cuenta bancaria con el código contable "${normalizedCode}".`,
        { field: "accountCode" },
      );
    }

    if (input.isDefault) {
      await tx.bankAccount.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const created = await tx.bankAccount.create({
      data: {
        accountCode: normalizedCode,
        bankName: input.bankName,
        accountName: input.accountName,
        accountNumber: input.accountNumber,
        accountType: input.accountType,
        currency: "HNL",
        openingBalanceCents: input.openingBalanceCents,
        openingDate: input.openingDate,
        isDefault: input.isDefault,
        isActive: true,
        notes: input.notes ?? null,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "BANK_ACCOUNT_CREATED",
      entityType: "BankAccount",
      entityId: created.id,
      payload: {
        accountCode: created.accountCode,
        bankName: created.bankName,
        accountNumber: created.accountNumber,
        accountType: created.accountType,
        openingBalanceCents: created.openingBalanceCents,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function toggleBankAccountActiveUseCase(
  rawInput: z.infer<typeof toggleBankAccountActiveSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = toggleBankAccountActiveSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const account = await tx.bankAccount.findUnique({ where: { id: input.bankAccountId } });
    if (!account) {
      throw new DomainError("BANK_ACCOUNT_NOT_FOUND", "Cuenta bancaria no encontrada.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const updated = await tx.bankAccount.update({
      where: { id: account.id },
      data: { isActive: input.isActive },
    });

    await appendAuditEntry(tx, {
      eventType: "BANK_ACCOUNT_TOGGLED",
      entityType: "BankAccount",
      entityId: updated.id,
      payload: {
        accountCode: updated.accountCode,
        isActive: updated.isActive,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function recordBankTransactionUseCase(
  rawInput: z.infer<typeof recordBankTransactionSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = recordBankTransactionSchema.parse(rawInput);
  const policy = validateBankCategoryDirection(input.category, input.direction);

  return prisma.$transaction(async (tx) => {
    const account = await tx.bankAccount.findUnique({ where: { id: input.bankAccountId } });
    if (!account) {
      throw new DomainError("BANK_ACCOUNT_NOT_FOUND", "Cuenta bancaria no encontrada.");
    }
    if (!account.isActive) {
      throw new DomainError(
        "BANK_ACCOUNT_INACTIVE",
        `La cuenta ${account.accountCode} está inactiva y no admite nuevos movimientos.`,
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    let linkedCashSessionId: string | null = null;
    if (
      input.syncCashSessionId &&
      (input.category === "DEPOSITO_CAJA" || input.category === "RETIRO_A_CAJA")
    ) {
      const session = await tx.cashSession.findUnique({ where: { id: input.syncCashSessionId } });
      if (session && session.status === "ABIERTA") {
        linkedCashSessionId = session.id;
        await tx.cashMovement.create({
          data: {
            cashSessionId: session.id,
            userId: input.userId,
            type: input.category === "DEPOSITO_CAJA" ? "RETIRO" : "INGRESO",
            amountCents: input.amountCents,
            reason:
              input.category === "DEPOSITO_CAJA"
                ? `Depósito a banco ${account.bankName} (${account.accountCode})`
                : `Retiro desde banco ${account.bankName} (${account.accountCode})`,
            createdAt: now,
          },
        });
      }
    }

    const created = await tx.bankTransaction.create({
      data: {
        bankAccountId: account.id,
        transactionDate: input.transactionDate,
        direction: input.direction,
        category: input.category,
        paymentInstrument: input.paymentInstrument,
        reference: input.reference ?? null,
        counterparty: input.counterparty ?? null,
        description: input.description,
        amountCents: input.amountCents,
        counterpartAccountCode: policy.counterpartAccountCode,
        isReconciled: input.isReconciled,
        reconciledDate: input.isReconciled ? input.transactionDate : null,
        status: "ACTIVA",
        cashSessionId: linkedCashSessionId,
        userId: input.userId,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "BANK_TRANSACTION_RECORDED",
      entityType: "BankTransaction",
      entityId: created.id,
      payload: {
        accountCode: account.accountCode,
        direction: created.direction,
        category: created.category,
        paymentInstrument: created.paymentInstrument,
        amountCents: created.amountCents,
        counterpartAccountCode: created.counterpartAccountCode,
        reference: created.reference,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function transferBetweenBankAccountsUseCase(
  rawInput: z.infer<typeof transferBetweenBankAccountsSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = transferBetweenBankAccountsSchema.parse(rawInput);
  if (input.fromBankAccountId === input.toBankAccountId) {
    throw new DomainError(
      "BANK_TRANSFER_SAME_ACCOUNT",
      "La cuenta origen y destino deben ser diferentes.",
      { field: "toBankAccountId" },
    );
  }

  return prisma.$transaction(async (tx) => {
    const [fromAcc, toAcc] = await Promise.all([
      tx.bankAccount.findUnique({ where: { id: input.fromBankAccountId } }),
      tx.bankAccount.findUnique({ where: { id: input.toBankAccountId } }),
    ]);

    if (!fromAcc || !toAcc) {
      throw new DomainError("BANK_ACCOUNT_NOT_FOUND", "Cuenta bancaria origen o destino no encontrada.");
    }
    if (!fromAcc.isActive || !toAcc.isActive) {
      throw new DomainError(
        "BANK_ACCOUNT_INACTIVE",
        "Ambas cuentas bancarias deben estar activas para registrar un traspaso.",
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();
    const transferGroupId = `TRF-${randomUUID().slice(0, 8).toUpperCase()}`;

    const outTx = await tx.bankTransaction.create({
      data: {
        bankAccountId: fromAcc.id,
        transactionDate: input.transactionDate,
        direction: "EGRESO",
        category: "TRANSFERENCIA_SALIDA",
        paymentInstrument: "TRANSFERENCIA",
        reference: input.reference ?? transferGroupId,
        counterparty: `${toAcc.bankName} (${toAcc.accountCode})`,
        description: input.description,
        amountCents: input.amountCents,
        counterpartAccountCode: toAcc.accountCode,
        isReconciled: input.isReconciled,
        reconciledDate: input.isReconciled ? input.transactionDate : null,
        status: "ACTIVA",
        transferGroupId,
        userId: input.userId,
        createdAt: now,
      },
    });

    const inTx = await tx.bankTransaction.create({
      data: {
        bankAccountId: toAcc.id,
        transactionDate: input.transactionDate,
        direction: "INGRESO",
        category: "TRANSFERENCIA_ENTRADA",
        paymentInstrument: "TRANSFERENCIA",
        reference: input.reference ?? transferGroupId,
        counterparty: `${fromAcc.bankName} (${fromAcc.accountCode})`,
        description: input.description,
        amountCents: input.amountCents,
        counterpartAccountCode: fromAcc.accountCode,
        isReconciled: input.isReconciled,
        reconciledDate: input.isReconciled ? input.transactionDate : null,
        status: "ACTIVA",
        transferGroupId,
        userId: input.userId,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "BANK_TRANSFER_RECORDED",
      entityType: "BankTransaction",
      entityId: outTx.id,
      payload: {
        transferGroupId,
        fromAccountCode: fromAcc.accountCode,
        toAccountCode: toAcc.accountCode,
        amountCents: input.amountCents,
        outTxId: outTx.id,
        inTxId: inTx.id,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return { transferGroupId, outTx, inTx };
  });
}

export async function toggleBankTransactionReconciledUseCase(
  rawInput: z.infer<typeof toggleBankTransactionReconciledSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = toggleBankTransactionReconciledSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const record = await tx.bankTransaction.findUnique({ where: { id: input.transactionId } });
    if (!record) {
      throw new DomainError("VALIDATION_ERROR", "Movimiento bancario no encontrado.");
    }
    if (record.status === "ANULADA") {
      throw new DomainError(
        "BANK_TRANSACTION_ALREADY_VOIDED",
        "No se puede conciliar un movimiento anulado.",
      );
    }

    const todayIso = formatIsoCalendarDate(clock.now());
    return tx.bankTransaction.update({
      where: { id: record.id },
      data: {
        isReconciled: input.isReconciled,
        reconciledDate: input.isReconciled ? (input.reconciledDate ?? todayIso) : null,
      },
    });
  });
}

export async function voidBankTransactionUseCase(
  rawInput: z.infer<typeof voidBankTransactionSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = voidBankTransactionSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const record = await tx.bankTransaction.findUnique({ where: { id: input.transactionId } });
    if (!record) {
      throw new DomainError("VALIDATION_ERROR", "Movimiento bancario no encontrado.");
    }
    if (record.status === "ANULADA") {
      throw new DomainError(
        "BANK_TRANSACTION_ALREADY_VOIDED",
        "Este movimiento bancario ya fue anulado.",
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    if (record.transferGroupId) {
      await tx.bankTransaction.updateMany({
        where: { transferGroupId: record.transferGroupId },
        data: {
          status: "ANULADA",
          isReconciled: false,
          reconciledDate: null,
          voidReason: input.reason,
        },
      });
    } else {
      await tx.bankTransaction.update({
        where: { id: record.id },
        data: {
          status: "ANULADA",
          isReconciled: false,
          reconciledDate: null,
          voidReason: input.reason,
        },
      });
    }

    await appendAuditEntry(tx, {
      eventType: "BANK_TRANSACTION_VOIDED",
      entityType: "BankTransaction",
      entityId: record.id,
      payload: {
        transactionId: record.id,
        transferGroupId: record.transferGroupId,
        amountCents: record.amountCents,
        reason: input.reason,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return { id: record.id, transferGroupId: record.transferGroupId };
  });
}

export async function saveBankReconciliationUseCase(
  rawInput: z.infer<typeof saveBankReconciliationSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = saveBankReconciliationSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const account = await tx.bankAccount.findUnique({
      where: { id: input.bankAccountId },
      include: { transactions: true },
    });
    if (!account) {
      throw new DomainError("BANK_ACCOUNT_NOT_FOUND", "Cuenta bancaria no encontrada.");
    }

    const result = calculateBankReconciliation({
      openingBalanceCents: account.openingBalanceCents,
      transactions: account.transactions.map(toDomainTx),
      statementBalanceCents: input.statementBalanceCents,
      cutoffDateIso: input.cutoffDate,
      bankAccountCode: account.accountCode,
    });

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const saved = await tx.bankReconciliation.create({
      data: {
        bankAccountId: account.id,
        cutoffDate: input.cutoffDate,
        bookBalanceCents: result.bookBalanceCents,
        statementBalanceCents: result.statementBalanceCents,
        depositsInTransitCents: result.depositsInTransitCents,
        checksInTransitCents: result.checksInTransitCents,
        adjustedBankBalanceCents: result.adjustedBankBalanceCents,
        differenceCents: result.differenceCents,
        status: result.status,
        notes: input.notes ?? null,
        userId: input.userId,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "BANK_RECONCILIATION_SAVED",
      entityType: "BankReconciliation",
      entityId: saved.id,
      payload: {
        accountCode: account.accountCode,
        cutoffDate: saved.cutoffDate,
        bookBalanceCents: saved.bookBalanceCents,
        statementBalanceCents: saved.statementBalanceCents,
        differenceCents: saved.differenceCents,
        status: saved.status,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return { saved, result };
  });
}

export async function exportBankLedgerCsvUseCase(bankAccountId?: string | null): Promise<string> {
  const accounts = await prisma.bankAccount.findMany({
    where: bankAccountId ? { id: bankAccountId } : undefined,
    include: { transactions: { orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }] } },
    orderBy: { accountCode: "asc" },
  });

  return exportBankLedgerCsv(
    accounts.map((acc) => ({
      accountCode: acc.accountCode,
      bankName: acc.bankName,
      accountNumber: acc.accountNumber,
      accountType: (acc.accountType as BankAccountType) || "CHEQUES",
      openingDate: acc.openingDate,
      ledger: computeBankLedger(acc.openingBalanceCents, acc.transactions.map(toDomainTx), {
        bankAccountCode: acc.accountCode,
      }),
    })),
  );
}
