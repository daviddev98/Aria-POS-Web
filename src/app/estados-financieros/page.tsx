import {
  FinancialStatementScope,
  getFinancialStatementsUseCase,
} from "@/application/use-cases/accounting";
import { FinancialStatementsView } from "@/components/accounting/financial-statements-view";
import { toHondurasCalendarDate } from "@/domain/sar/dates";

export const dynamic = "force-dynamic";

export default async function FinancialStatementsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; scope?: string }>;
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
  const scope: FinancialStatementScope = params.scope === "YEAR" ? "YEAR" : "MONTH";

  const data = await getFinancialStatementsUseCase({ year, month, scope });

  return <FinancialStatementsView data={data} />;
}
