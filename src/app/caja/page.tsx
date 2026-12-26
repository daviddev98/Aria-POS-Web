import { CashSessionView } from "@/components/cash/cash-session-view";
import { addMoney, sumMoney } from "@/domain/sar/money";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function CashPage() {
  const [emissionPoint, openSession, closedSessions] = await Promise.all([
    prisma.emissionPoint.findFirstOrThrow(),
    prisma.cashSession.findFirst({
      where: { status: "ABIERTA" },
      include: {
        user: true,
        invoices: {
          where: { status: "EMITIDA" },
          include: { payments: true },
        },
        movements: {
          include: { user: true },
          orderBy: { createdAt: "desc" },
        },
        receivablePayments: true,
      },
    }),
    prisma.cashSession.findMany({
      where: { status: "CERRADA" },
      include: { user: true },
      orderBy: { closedAt: "desc" },
      take: 15,
    }),
  ]);

  let openSummary = null;
  if (openSession) {
    let cashSalesNetCents = 0;
    let cardSalesCents = 0;
    let transferSalesCents = 0;
    let creditSalesCents = 0;

    for (const inv of openSession.invoices) {
      let invCash = 0;
      for (const p of inv.payments) {
        if (p.method === "EFECTIVO") invCash += p.amountCents;
        else if (p.method === "TARJETA") cardSalesCents += p.amountCents;
        else if (p.method === "TRANSFERENCIA") transferSalesCents += p.amountCents;
        else if (p.method === "CREDITO") creditSalesCents += p.amountCents;
      }
      cashSalesNetCents += Math.max(0, invCash - inv.changeCents);
    }

    const cashReceivables = sumMoney(
      openSession.receivablePayments
        .filter((r) => r.method === "EFECTIVO")
        .map((r) => r.amountCents),
    );
    const cashInCents = sumMoney(
      openSession.movements.filter((m) => m.type === "INGRESO").map((m) => m.amountCents),
    );
    const cashOutCents = sumMoney(
      openSession.movements.filter((m) => m.type === "RETIRO").map((m) => m.amountCents),
    );
    const expectedCashCents =
      addMoney(
        addMoney(openSession.openingFundCents, addMoney(cashSalesNetCents, cashReceivables)),
        cashInCents,
      ) - cashOutCents;

    openSummary = {
      id: openSession.id,
      cashierName: openSession.user.name,
      openedAtIso: openSession.openedAt.toISOString(),
      openingFundCents: openSession.openingFundCents,
      cashSalesNetCents: addMoney(cashSalesNetCents, cashReceivables),
      cardSalesCents,
      transferSalesCents,
      creditSalesCents,
      cashInCents,
      cashOutCents,
      expectedCashCents,
      invoiceCount: openSession.invoices.length,
      movements: openSession.movements.map((m) => ({
        id: m.id,
        type: m.type,
        amountCents: m.amountCents,
        reason: m.reason,
        userName: m.user.name,
        createdAtIso: m.createdAt.toISOString(),
      })),
    };
  }

  return (
    <CashSessionView
      emissionPointId={emissionPoint.id}
      openSession={openSummary}
      closedSessions={closedSessions.map((s) => ({
        id: s.id,
        cashierName: s.user.name,
        openedAtIso: s.openedAt.toISOString(),
        closedAtIso: s.closedAt?.toISOString() ?? null,
        openingFundCents: s.openingFundCents,
        expectedCashCents: s.expectedCashCents ?? 0,
        countedCashCents: s.countedCashCents ?? 0,
        differenceCents: s.differenceCents ?? 0,
        closeStatus: s.closeStatus ?? "CUADRADO",
        notes: s.notes,
      }))}
    />
  );
}
