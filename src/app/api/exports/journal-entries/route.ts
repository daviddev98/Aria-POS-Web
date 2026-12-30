import { NextResponse } from "next/server";
import { exportJournalEntriesCsvUseCase } from "@/application/use-cases/journal-entries";
import { formatIsoCalendarDate } from "@/domain/sar/dates";

export const dynamic = "force-dynamic";

export async function GET() {
  const csv = await exportJournalEntriesCsvUseCase();
  const dateStr = formatIsoCalendarDate(new Date());

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="libro-diario-partidas-aria-${dateStr}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
