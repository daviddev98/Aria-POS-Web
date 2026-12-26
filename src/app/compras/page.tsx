import { PurchasesView } from "@/components/purchases/purchases-view";
import { formatIsoCalendarDate, toHondurasCalendarDate } from "@/domain/sar/dates";
import { formatDocumentNumberForDmc } from "@/domain/sar/document-number";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function PurchasesPage() {
  const todayCal = toHondurasCalendarDate(new Date());
  const todayIso = formatIsoCalendarDate(todayCal);
  const purchases = await prisma.purchase.findMany({
    include: { supplier: true },
    orderBy: [{ accountingDate: "desc" }, { createdAt: "desc" }],
  });

  return (
    <PurchasesView
      defaultDateIso={todayIso}
      currentYear={todayCal.year}
      currentMonth={todayCal.month}
      purchases={purchases.map((p) => ({
        id: p.id,
        supplierRtn: p.supplier.rtn,
        supplierName: p.supplier.name,
        documentClass: p.documentClass as "FA" | "OC",
        cai: p.cai,
        documentNumber: p.documentNumber,
        dmcDocumentNumber:
          p.documentClass === "FA" ? formatDocumentNumberForDmc(p.documentNumber) : p.documentNumber,
        issueDate: p.issueDate,
        accountingDate: p.accountingDate,
        oceNumber: p.oceNumber,
        resolutionNumber: p.resolutionNumber,
        exemptAmountCents: p.exemptAmountCents,
        exoneratedAmountCents: p.exoneratedAmountCents,
        taxableBase15Cents: p.taxableBase15Cents,
        taxableBase18Cents: p.taxableBase18Cents,
        isv15Cents: p.isv15Cents,
        isv18Cents: p.isv18Cents,
        totalCents: p.totalCents,
      }))}
    />
  );
}
