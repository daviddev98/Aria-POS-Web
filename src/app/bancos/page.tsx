import { BanksView } from "@/components/accounting/banks-view";
import {
  BankAccountType,
  BankPaymentInstrument,
  BankTransactionCategory,
  BankTransactionInput,
  computeBankLedger,
  summarizeBankAccounts,
} from "@/domain/accounting/banking";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function BanksPage() {
  const todayIso = formatIsoCalendarDate(new Date());

  const [accounts, openCashSession] = await Promise.all([
    prisma.bankAccount.findMany({
      include: {
        transactions: {
          orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }],
        },
        reconciliations: {
          include: { user: { select: { name: true } } },
          orderBy: [{ cutoffDate: "desc" }, { createdAt: "desc" }],
          take: 15,
        },
      },
      orderBy: [{ isActive: "desc" }, { isDefault: "desc" }, { accountCode: "asc" }],
    }),
    prisma.cashSession.findFirst({ where: { status: "ABIERTA" } }),
  ]);

  const serializedAccounts = accounts.map((acc) => {
    const domainTxs: BankTransactionInput[] = acc.transactions.map((t) => ({
      id: t.id,
      transactionDate: t.transactionDate,
      direction: t.direction === "INGRESO" ? "INGRESO" : "EGRESO",
      category: t.category as BankTransactionCategory,
      paymentInstrument: t.paymentInstrument as BankPaymentInstrument,
      reference: t.reference,
      counterparty: t.counterparty,
      description: t.description,
      amountCents: t.amountCents,
      counterpartAccountCode: t.counterpartAccountCode,
      isReconciled: t.isReconciled,
      reconciledDate: t.reconciledDate,
      status: t.status === "ANULADA" ? "ANULADA" : "ACTIVA",
      createdAtIso: t.createdAt.toISOString(),
    }));

    const ledger = computeBankLedger(acc.openingBalanceCents, domainTxs, {
      bankAccountCode: acc.accountCode,
    });

    return {
      id: acc.id,
      accountCode: acc.accountCode,
      bankName: acc.bankName,
      accountName: acc.accountName,
      accountNumber: acc.accountNumber,
      accountType: (acc.accountType as BankAccountType) || "CHEQUES",
      currency: acc.currency,
      openingBalanceCents: acc.openingBalanceCents,
      openingDate: acc.openingDate,
      isDefault: acc.isDefault,
      isActive: acc.isActive,
      notes: acc.notes,
      ledger,
      reconciliations: acc.reconciliations.map((r) => ({
        id: r.id,
        cutoffDate: r.cutoffDate,
        bookBalanceCents: r.bookBalanceCents,
        statementBalanceCents: r.statementBalanceCents,
        depositsInTransitCents: r.depositsInTransitCents,
        checksInTransitCents: r.checksInTransitCents,
        adjustedBankBalanceCents: r.adjustedBankBalanceCents,
        differenceCents: r.differenceCents,
        status: r.status,
        notes: r.notes,
        userName: r.user.name,
        createdAtIso: r.createdAt.toISOString(),
      })),
    };
  });

  const overview = summarizeBankAccounts(
    serializedAccounts.map((a) => ({ isActive: a.isActive, ledger: a.ledger })),
  );

  return (
    <BanksView
      defaultDateIso={todayIso}
      accounts={serializedAccounts}
      overview={overview}
      openCashSessionId={openCashSession?.id ?? null}
    />
  );
}
