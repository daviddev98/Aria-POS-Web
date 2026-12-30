import { PayablesView } from "@/components/payables/payables-view";
import { evaluatePayable, PayableType } from "@/domain/sales/payables";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function PayablesPage() {
  const todayIso = formatIsoCalendarDate(new Date());

  const [payables, suppliers, openCashSession, bankAccounts] = await Promise.all([
    prisma.payable.findMany({
      include: {
        supplier: true,
        purchase: { select: { id: true, documentClass: true, documentNumber: true } },
        installments: { orderBy: { installmentNumber: "asc" } },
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

  const rows = payables.map((p) => {
    const payableType: PayableType = p.payableType === "CREDITO" ? "CREDITO" : "CORRIENTE";
    const evaluation = evaluatePayable({
      originalAmountCents: p.originalAmountCents,
      paidAmountCents: p.paidAmountCents,
      dueDate: p.dueDate,
      currentDate: todayIso,
      payableType,
      installments: p.installments.map((inst) => ({
        installmentNumber: inst.installmentNumber,
        dueDate: inst.dueDate,
        amountCents: inst.amountCents,
        paidAmountCents: inst.paidAmountCents,
      })),
    });

    return {
      id: p.id,
      payableType,
      supplierId: p.supplierId,
      supplierName: p.supplier.name,
      supplierRtn: p.supplier.rtn,
      supplierPhone: p.supplier.phone,
      documentReference: p.documentReference,
      description: p.description,
      purchaseClass: p.purchase?.documentClass ?? null,
      issueDate: p.issueDate,
      dueDate: p.dueDate,
      installmentCount: p.installmentCount,
      installmentFrequency: p.installmentFrequency,
      interestRateBps: p.interestRateBps,
      originalAmountCents: p.originalAmountCents,
      paidAmountCents: p.paidAmountCents,
      balanceCents: evaluation.balanceCents,
      status: evaluation.status,
      daysOverdue: evaluation.daysOverdue,
      daysUntilDue: evaluation.daysUntilDue,
      completionPercent: evaluation.completionPercent,
      totalInstallments: evaluation.totalInstallments,
      paidInstallments: evaluation.paidInstallments,
      overdueInstallments: evaluation.overdueInstallments,
      nextDueDate: evaluation.nextDueDate,
      installments: evaluation.evaluatedInstallments,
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

  return (
    <PayablesView
      defaultDateIso={todayIso}
      rows={rows}
      suppliers={suppliers.map((s) => ({
        id: s.id,
        rtn: s.rtn,
        name: s.name,
        phone: s.phone,
      }))}
      openCashSessionId={openCashSession?.id ?? null}
      bankAccounts={bankAccounts}
    />
  );
}
