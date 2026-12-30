import { JournalEntriesView } from "@/components/accounting/journal-entries-view";
import {
  computeJournalAccountBalances,
  JournalEntryStatus,
  JournalEntryType,
  summarizeJournalEntries,
} from "@/domain/accounting/journal-entries";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function JournalEntriesPage() {
  const todayIso = formatIsoCalendarDate(new Date());

  const entries = await prisma.journalEntry.findMany({
    include: {
      user: { select: { name: true } },
      lines: { orderBy: { lineNumber: "asc" } },
    },
    orderBy: [{ entryDate: "desc" }, { entryNumber: "desc" }],
  });

  const serialized = entries.map((e) => ({
    id: e.id,
    entryNumber: e.entryNumber,
    entryDate: e.entryDate,
    entryType: (e.entryType as JournalEntryType) || "DIARIO",
    status: (e.status as JournalEntryStatus) || "CONTABILIZADA",
    description: e.description,
    reference: e.reference,
    totalDebitCents: e.totalDebitCents,
    totalCreditCents: e.totalCreditCents,
    reversalOfEntryId: e.reversalOfEntryId,
    voidReason: e.voidReason,
    userName: e.user.name,
    createdAtIso: e.createdAt.toISOString(),
    lines: e.lines.map((l) => ({
      id: l.id,
      lineNumber: l.lineNumber,
      accountCode: l.accountCode,
      accountName: l.accountName,
      memo: l.memo,
      debitCents: l.debitCents,
      creditCents: l.creditCents,
    })),
  }));

  const summary = summarizeJournalEntries(serialized);
  const accountBalances = computeJournalAccountBalances(serialized);

  return (
    <JournalEntriesView
      defaultDateIso={todayIso}
      entries={serialized}
      summary={summary}
      accountBalances={accountBalances}
    />
  );
}
