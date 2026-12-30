import { NextRequest, NextResponse } from "next/server";
import { exportBankLedgerCsvUseCase } from "@/application/use-cases/banking";
import { formatIsoCalendarDate } from "@/domain/sar/dates";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const accountId = request.nextUrl.searchParams.get("accountId");
  const csv = await exportBankLedgerCsvUseCase(accountId);
  const dateStr = formatIsoCalendarDate(new Date());

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="libro-bancos-aria-${dateStr}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
