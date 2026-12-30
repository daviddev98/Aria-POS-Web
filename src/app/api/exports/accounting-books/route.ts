import { NextRequest, NextResponse } from "next/server";
import {
  AccountingBookScope,
  AccountingBookSourceFilter,
  exportAccountingBookCsvUseCase,
  exportAccountingBookExcelUseCase,
} from "@/application/use-cases/accounting-books";
import { AccountingBookSource } from "@/domain/accounting/accounting-books";
import { toHondurasCalendarDate } from "@/domain/sar/dates";

export const dynamic = "force-dynamic";

const VALID_ENTRY_SOURCES = new Set<string>([
  "MANUAL",
  "VENTA",
  "NOTA_CREDITO",
  "NOTA_DEBITO",
  "COMPRA",
  "COBRO_CXC",
  "PAGO_CXP",
  "BANCO",
  "DEPRECIACION",
]);

export async function GET(request: NextRequest) {
  const today = toHondurasCalendarDate(new Date());
  const params = request.nextUrl.searchParams;

  const format = params.get("format") === "csv" ? "csv" : "xlsx";
  const rawBook = params.get("book");
  const book: "diario" | "mayor" | "ambos" =
    rawBook === "mayor" ? "mayor" : rawBook === "ambos" ? "ambos" : "diario";

  const year = Number.parseInt(params.get("year") ?? String(today.year), 10) || today.year;
  const monthRaw = Number.parseInt(params.get("month") ?? String(today.month), 10) || today.month;
  const month = Math.min(12, Math.max(1, monthRaw));
  const scope: AccountingBookScope = params.get("scope") === "YEAR" ? "YEAR" : "MONTH";
  const sourceParam = params.get("source");
  const sourceFilter: AccountingBookSourceFilter =
    sourceParam === "MANUAL" || sourceParam === "OPERATIONAL" ? sourceParam : "ALL";

  const periodTag = scope === "YEAR" ? `${year}` : `${year}-${String(month).padStart(2, "0")}`;

  if (format === "csv") {
    const csvBook: "diario" | "mayor" = book === "mayor" ? "mayor" : "diario";
    const csv = await exportAccountingBookCsvUseCase({
      book: csvBook,
      year,
      month,
      scope,
      sourceFilter,
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="libro-${csvBook}-aria-${periodTag}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const rawEntrySource = params.get("entrySource");
  const entrySource: "TODOS" | AccountingBookSource =
    rawEntrySource && VALID_ENTRY_SOURCES.has(rawEntrySource)
      ? (rawEntrySource as AccountingBookSource)
      : "TODOS";
  const search = params.get("search") ?? "";
  const accountCode = params.get("account") ?? "ALL_ACTIVE";

  const buffer = await exportAccountingBookExcelUseCase({
    book,
    year,
    month,
    scope,
    sourceFilter,
    entrySource,
    search,
    accountCode,
  });

  const bookSlug = book === "ambos" ? "diario-y-mayor" : book;
  const filename = `libro-${bookSlug}-aria-${periodTag}.xlsx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
