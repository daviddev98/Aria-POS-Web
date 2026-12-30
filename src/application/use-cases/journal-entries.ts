import { z } from "zod";
import { Clock, SystemClock } from "@/application/ports/clock";
import {
  createJournalEntrySchema,
  postJournalEntrySchema,
  reverseJournalEntrySchema,
  voidJournalEntrySchema,
} from "@/application/dto/schemas";
import {
  buildReversalLines,
  exportJournalEntriesCsv,
  formatJournalEntryNumber,
  JournalEntryStatus,
  JournalEntryType,
  validateJournalEntryLines,
} from "@/domain/accounting/journal-entries";
import { DomainError } from "@/domain/sar/errors";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";

async function nextEntryNumberForYear(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  entryDate: string,
): Promise<string> {
  const year = Number.parseInt(entryDate.slice(0, 4), 10) || 2026;
  const prefix = `P-${year}-`;
  const latest = await tx.journalEntry.findFirst({
    where: { entryNumber: { startsWith: prefix } },
    orderBy: { entryNumber: "desc" },
    select: { entryNumber: true },
  });
  const lastSeq = latest ? Number.parseInt(latest.entryNumber.slice(prefix.length), 10) || 0 : 0;
  return formatJournalEntryNumber(year, lastSeq + 1);
}

export async function createJournalEntryUseCase(
  rawInput: z.infer<typeof createJournalEntrySchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createJournalEntrySchema.parse(rawInput);
  const validated = validateJournalEntryLines(input.lines, {
    requireBalanced: input.postImmediately,
  });

  return prisma.$transaction(async (tx) => {
    const entryNumber = await nextEntryNumberForYear(tx, input.entryDate);
    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();
    const status: JournalEntryStatus = input.postImmediately ? "CONTABILIZADA" : "BORRADOR";

    const created = await tx.journalEntry.create({
      data: {
        entryNumber,
        entryDate: input.entryDate,
        entryType: input.entryType,
        status,
        description: input.description,
        reference: input.reference || null,
        totalDebitCents: validated.totalDebitCents,
        totalCreditCents: validated.totalCreditCents,
        postedAt: input.postImmediately ? now : null,
        userId: input.userId,
        createdAt: now,
        lines: {
          create: validated.lines.map((l) => ({
            lineNumber: l.lineNumber,
            accountCode: l.accountCode,
            accountName: l.accountName,
            memo: l.memo,
            debitCents: l.debitCents,
            creditCents: l.creditCents,
          })),
        },
      },
      include: { lines: { orderBy: { lineNumber: "asc" } } },
    });

    await appendAuditEntry(tx, {
      eventType: input.postImmediately ? "JOURNAL_ENTRY_POSTED" : "JOURNAL_ENTRY_CREATED",
      entityType: "JournalEntry",
      entityId: created.id,
      payload: {
        entryNumber: created.entryNumber,
        entryDate: created.entryDate,
        entryType: created.entryType,
        status: created.status,
        totalDebitCents: created.totalDebitCents,
        totalCreditCents: created.totalCreditCents,
        lineCount: created.lines.length,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function postJournalEntryUseCase(
  rawInput: z.infer<typeof postJournalEntrySchema>,
  clock: Clock = new SystemClock(),
) {
  const input = postJournalEntrySchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const entry = await tx.journalEntry.findUnique({
      where: { id: input.journalEntryId },
      include: { lines: { orderBy: { lineNumber: "asc" } } },
    });
    if (!entry) {
      throw new DomainError("JOURNAL_ENTRY_NOT_FOUND", "Partida contable no encontrada.");
    }
    if (entry.status !== "BORRADOR") {
      throw new DomainError(
        "JOURNAL_ENTRY_INVALID_STATE",
        "Solo las partidas en estado BORRADOR pueden contabilizarse.",
      );
    }

    const validated = validateJournalEntryLines(
      entry.lines.map((l) => ({
        accountCode: l.accountCode,
        memo: l.memo,
        debitCents: l.debitCents,
        creditCents: l.creditCents,
      })),
      { requireBalanced: true },
    );

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const updated = await tx.journalEntry.update({
      where: { id: entry.id },
      data: {
        status: "CONTABILIZADA",
        postedAt: now,
        totalDebitCents: validated.totalDebitCents,
        totalCreditCents: validated.totalCreditCents,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "JOURNAL_ENTRY_POSTED",
      entityType: "JournalEntry",
      entityId: updated.id,
      payload: {
        entryNumber: updated.entryNumber,
        totalDebitCents: updated.totalDebitCents,
        totalCreditCents: updated.totalCreditCents,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function reverseJournalEntryUseCase(
  rawInput: z.infer<typeof reverseJournalEntrySchema>,
  clock: Clock = new SystemClock(),
) {
  const input = reverseJournalEntrySchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const origin = await tx.journalEntry.findUnique({
      where: { id: input.journalEntryId },
      include: { lines: { orderBy: { lineNumber: "asc" } } },
    });
    if (!origin) {
      throw new DomainError("JOURNAL_ENTRY_NOT_FOUND", "Partida contable no encontrada.");
    }
    if (origin.status !== "CONTABILIZADA") {
      throw new DomainError(
        "JOURNAL_ENTRY_INVALID_STATE",
        "Solo puede revertir partidas en estado CONTABILIZADA.",
      );
    }

    const reversalLines = buildReversalLines(
      origin.lines.map((l) => ({
        accountCode: l.accountCode,
        memo: l.memo,
        debitCents: l.debitCents,
        creditCents: l.creditCents,
      })),
    );
    const validated = validateJournalEntryLines(reversalLines, { requireBalanced: true });
    const entryNumber = await nextEntryNumberForYear(tx, input.reversalDate);
    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const reversal = await tx.journalEntry.create({
      data: {
        entryNumber,
        entryDate: input.reversalDate,
        entryType: "AJUSTE",
        status: "CONTABILIZADA",
        description: `Reversión de ${origin.entryNumber}: ${input.reason}`,
        reference: `REV-${origin.entryNumber}`,
        totalDebitCents: validated.totalDebitCents,
        totalCreditCents: validated.totalCreditCents,
        reversalOfEntryId: origin.id,
        postedAt: now,
        userId: input.userId,
        createdAt: now,
        lines: {
          create: validated.lines.map((l) => ({
            lineNumber: l.lineNumber,
            accountCode: l.accountCode,
            accountName: l.accountName,
            memo: l.memo,
            debitCents: l.debitCents,
            creditCents: l.creditCents,
          })),
        },
      },
    });

    await appendAuditEntry(tx, {
      eventType: "JOURNAL_ENTRY_REVERSED",
      entityType: "JournalEntry",
      entityId: reversal.id,
      payload: {
        reversalEntryNumber: reversal.entryNumber,
        originEntryNumber: origin.entryNumber,
        originEntryId: origin.id,
        reason: input.reason,
        amountCents: reversal.totalDebitCents,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return reversal;
  });
}

export async function voidJournalEntryUseCase(
  rawInput: z.infer<typeof voidJournalEntrySchema>,
  clock: Clock = new SystemClock(),
) {
  const input = voidJournalEntrySchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const entry = await tx.journalEntry.findUnique({ where: { id: input.journalEntryId } });
    if (!entry) {
      throw new DomainError("JOURNAL_ENTRY_NOT_FOUND", "Partida contable no encontrada.");
    }
    if (entry.status === "ANULADA") {
      throw new DomainError("JOURNAL_ENTRY_INVALID_STATE", "Esta partida ya se encuentra anulada.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const updated = await tx.journalEntry.update({
      where: { id: entry.id },
      data: {
        status: "ANULADA",
        voidReason: input.reason,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "JOURNAL_ENTRY_VOIDED",
      entityType: "JournalEntry",
      entityId: updated.id,
      payload: {
        entryNumber: updated.entryNumber,
        previousStatus: entry.status,
        reason: input.reason,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function exportJournalEntriesCsvUseCase(): Promise<string> {
  const entries = await prisma.journalEntry.findMany({
    include: { lines: { orderBy: { lineNumber: "asc" } } },
    orderBy: [{ entryDate: "asc" }, { entryNumber: "asc" }],
  });

  return exportJournalEntriesCsv(
    entries.map((e) => ({
      entryNumber: e.entryNumber,
      entryDate: e.entryDate,
      entryType: (e.entryType as JournalEntryType) || "DIARIO",
      status: (e.status as JournalEntryStatus) || "CONTABILIZADA",
      description: e.description,
      reference: e.reference,
      lines: e.lines.map((l) => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        memo: l.memo,
        debitCents: l.debitCents,
        creditCents: l.creditCents,
      })),
    })),
  );
}
