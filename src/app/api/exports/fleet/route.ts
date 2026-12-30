import { NextResponse } from "next/server";
import { exportFleetPerformanceCsvUseCase } from "@/application/use-cases/fleet";
import { formatIsoCalendarDate } from "@/domain/sar/dates";

export const dynamic = "force-dynamic";

export async function GET() {
  const csv = await exportFleetPerformanceCsvUseCase();
  const dateStr = formatIsoCalendarDate(new Date());

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="flota-transporte-aria-${dateStr}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
