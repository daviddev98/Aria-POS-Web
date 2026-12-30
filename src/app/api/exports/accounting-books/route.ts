import { NextRequest, NextResponse } from "next/server";
import {
  AccountingBookScope,
  AccountingBookSourceFilter,
  exportAccountingBookCsvUseCase,
} from "@/application/use-cases/accounting-books";
import { toHondurasCalendarDate } from "@/domain/sar/dates";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const today = toHondurasCalendarDate(new Date());
  const params = request.nextUrl.searchParams;

  const book = params.get("book") === "mayor" ? "mayor" : "diario";
  const year = Number.parseInt(params.get("year") ?? String(today.year), 10) || today.year;
  const monthRaw = Number.parseInt(params.get("month") ?? String(today.month), 10) || today.month;
  const month = Math.min(12, Math.max(1, monthRaw));
  const scope: AccountingBookScope = params.get("scope") === "YEAR" ? "YEAR" : "MONTH";
  const sourceParam = params.get("source");
  const sourceFilter: AccountingBookSourceFilter =
    sourceParam === "MANUAL" || sourceParam === "OPERATIONAL" ? sourceParam : "ALL";

  const csv = await exportAccountingBookCsvUseCase({
    book,
    year,
    month,
    scope,
    sourceFilter,
  });

  const periodTag = scope === "YEAR" ? `${year}` : `${year}-${String(month).padStart(2, "0")}`;
  const filename = `libro-${book}-aria-${periodTag}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
