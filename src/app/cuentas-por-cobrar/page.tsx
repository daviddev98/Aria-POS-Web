import { ReceivablesView } from "@/components/receivables/receivables-view";
import { buildWhatsAppReminderUrl, evaluateReceivable } from "@/domain/sales/receivables";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function ReceivablesPage() {
  const todayIso = formatIsoCalendarDate(new Date());
  const [company, receivables, openCashSession, bankAccounts] = await Promise.all([
    prisma.company.findFirstOrThrow(),
    prisma.receivable.findMany({
      include: {
        customer: true,
        invoice: true,
        payments: { orderBy: { paidAt: "desc" } },
      },
      orderBy: [{ dueDate: "asc" }],
    }),
    prisma.cashSession.findFirst({ where: { status: "ABIERTA" } }),
    prisma.bankAccount.findMany({
      where: { isActive: true },
      orderBy: [{ isDefault: "desc" }, { accountCode: "asc" }],
      select: {
        id: true,
        accountCode: true,
        bankName: true,
        accountName: true,
        isDefault: true,
      },
    }),
  ]);

  const rows = receivables.map((r) => {
    const evaluation = evaluateReceivable({
      originalAmountCents: r.originalAmountCents,
      paidAmountCents: r.paidAmountCents,
      dueDate: r.dueDate,
      currentDate: todayIso,
    });

    let whatsappUrl: string | null = null;
    if (evaluation.balanceCents > 0 && r.customer.phone) {
      try {
        whatsappUrl = buildWhatsAppReminderUrl({
          phone: r.customer.phone,
          customerName: r.customer.name,
          companyName: company.tradeName,
          invoiceNumber: r.invoice.documentNumber,
          balanceCents: evaluation.balanceCents,
          dueDate: r.dueDate,
        });
      } catch {
        whatsappUrl = null;
      }
    }

    return {
      id: r.id,
      invoiceId: r.invoiceId,
      invoiceNumber: r.invoice.documentNumber,
      customerName: r.customer.name,
      customerPhone: r.customer.phone,
      dueDate: r.dueDate,
      originalAmountCents: r.originalAmountCents,
      paidAmountCents: r.paidAmountCents,
      balanceCents: evaluation.balanceCents,
      status: evaluation.status,
      daysOverdue: evaluation.daysOverdue,
      whatsappUrl,
      paymentCount: r.payments.length,
    };
  });

  return (
    <ReceivablesView
      rows={rows}
      openCashSessionId={openCashSession?.id ?? null}
      bankAccounts={bankAccounts}
    />
  );
}
