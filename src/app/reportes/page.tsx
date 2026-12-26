import { getPeriodReportsUseCase } from "@/application/use-cases/reports";
import { ReportsView } from "@/components/reports/reports-view";
import { toHondurasCalendarDate } from "@/domain/sar/dates";
import { formatDocumentNumberForDmc } from "@/domain/sar/document-number";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const params = await searchParams;
  const today = toHondurasCalendarDate(new Date());

  const parsedYear = Number.parseInt(params.year ?? String(today.year), 10);
  const parsedMonth = Number.parseInt(params.month ?? String(today.month), 10);
  const year = Number.isFinite(parsedYear) ? parsedYear : today.year;
  const month =
    Number.isFinite(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
      ? parsedMonth
      : today.month;

  const data = await getPeriodReportsUseCase(year, month);

  return (
    <ReportsView
      year={year}
      month={month}
      isvReport={data.isvReport}
      ledgerRows={data.ledgerRows.map((r) => ({
        ...r,
        issueDate: String(r.issueDate),
      }))}
      dmcRows={data.purchases.map((p) => ({
        id: p.id,
        documentClass: p.documentClass === "OC" ? "OC-Otros comprobantes" : "FA-Factura",
        supplierRtn: p.supplier.rtn,
        supplierName: p.supplier.name,
        cai: p.cai ?? "",
        dmcDocumentNumber:
          p.documentClass === "FA" ? formatDocumentNumberForDmc(p.documentNumber) : p.documentNumber,
        issueDate: p.issueDate,
        accountingDate: p.accountingDate,
        exemptAmountCents: p.exemptAmountCents,
        exoneratedAmountCents: p.exoneratedAmountCents,
        taxableBase15Cents: p.taxableBase15Cents,
        taxableBase18Cents: p.taxableBase18Cents,
        totalCents: p.totalCents,
      }))}
    />
  );
}
