import { NextResponse } from "next/server";
import { exportFixedAssetsCsvUseCase } from "@/application/use-cases/accounting";
import { formatIsoCalendarDate } from "@/domain/sar/dates";

export async function GET() {
  const now = new Date();
  const csv = await exportFixedAssetsCsvUseCase(now);
  const filename = `aria-activos-fijos-${formatIsoCalendarDate(now)}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
