import { PayablesView } from "@/components/payables/payables-view";
import { evaluatePayable, summarizePayables } from "@/domain/sales/payables";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function PayablesPage() {
  const todayIso = formatIsoCalendarDate(new Date());

  const [payables, suppliers, openCashSession] = await Promise.all([
    prisma.payable.findMany({
      include: {
        supplier: true,
        purchase: { select: { id: true, documentClass: true, documentNumber: true } },
        payments: {
          include: { user: { select: { name: true } } },
          orderBy: { paidAt: "desc" },
        },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    }),
    prisma.supplier.findMany({
      orderBy: { name: "asc" },
    }),
    prisma.cashSession.findFirst({
      where: { status: "ABIERTA" },
    }),
  ]);

  const rows = payables.map((p) => {
    const evaluation = evaluatePayable({
      originalAmountCents: p.originalAmountCents,
      paidAmountCents: p.paidAmountCents,
      dueDate: p.dueDate,
      currentDate: todayIso,
    });

    return {
      id: p.id,
      supplierId: p.supplierId,
      supplierName: p.supplier.name,
      supplierRtn: p.supplier.rtn,
      supplierPhone: p.supplier.phone,
      documentReference: p.documentReference,
      description: p.description,
      purchaseClass: p.purchase?.documentClass ?? null,
      issueDate: p.issueDate,
      dueDate: p.dueDate,
      originalAmountCents: p.originalAmountCents,
      paidAmountCents: p.paidAmountCents,
      balanceCents: evaluation.balanceCents,
      status: evaluation.status,
      daysOverdue: evaluation.daysOverdue,
      daysUntilDue: evaluation.daysUntilDue,
      notes: p.notes,
      payments: p.payments.map((pay) => ({
        id: pay.id,
        amountCents: pay.amountCents,
        method: pay.method,
        reference: pay.reference,
        notes: pay.notes,
        paidAtIso: pay.paidAt.toISOString(),
        userName: pay.user.name,
      })),
    };
  });

  const summary = summarizePayables(
    rows.map((r) => ({
      balanceCents: r.balanceCents,
      status: r.status,
      daysOverdue: r.daysOverdue,
      daysUntilDue: r.daysUntilDue,
    })),
  );

  return (
    <PayablesView
      defaultDateIso={todayIso}
      rows={rows}
      summary={summary}
      suppliers={suppliers.map((s) => ({
        id: s.id,
        rtn: s.rtn,
        name: s.name,
        phone: s.phone,
      }))}
      openCashSessionId={openCashSession?.id ?? null}
    />
  );
}
