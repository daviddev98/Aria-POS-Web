import { NextRequest, NextResponse } from "next/server";
import { exportSalesLedgerCsvUseCase } from "@/application/use-cases/reports";
import { toHondurasCalendarDate } from "@/domain/sar/dates";

export async function GET(request: NextRequest) {
  const today = toHondurasCalendarDate(new Date());
  const yearParam = Number.parseInt(request.nextUrl.searchParams.get("year") ?? String(today.year), 10);
  const monthParam = Number.parseInt(
    request.nextUrl.searchParams.get("month") ?? String(today.month),
    10,
  );

  const year = Number.isFinite(yearParam) ? yearParam : today.year;
  const month = Number.isFinite(monthParam) && monthParam >= 1 && monthParam <= 12 ? monthParam : today.month;

  const csv = await exportSalesLedgerCsvUseCase(year, month);
  const filename = `aria-libro-ventas-${year}-${String(month).padStart(2, "0")}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
