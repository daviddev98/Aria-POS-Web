import {
  AccountingBookScope,
  AccountingBookSourceFilter,
  getAccountingBooksUseCase,
} from "@/application/use-cases/accounting-books";
import { AccountingBooksView } from "@/components/accounting/accounting-books-view";
import { toHondurasCalendarDate } from "@/domain/sar/dates";

export const dynamic = "force-dynamic";

export default async function AccountingBooksPage({
  searchParams,
}: {
  searchParams: Promise<{
    year?: string;
    month?: string;
    scope?: string;
    source?: string;
  }>;
}) {
  const params = await searchParams;
  const today = toHondurasCalendarDate(new Date());

  const year = params.year ? Number.parseInt(params.year, 10) || today.year : today.year;
  const monthRaw = params.month ? Number.parseInt(params.month, 10) || today.month : today.month;
  const month = Math.min(12, Math.max(1, monthRaw));
  const scope: AccountingBookScope = params.scope === "YEAR" ? "YEAR" : "MONTH";
  const sourceFilter: AccountingBookSourceFilter =
    params.source === "MANUAL" || params.source === "OPERATIONAL" ? params.source : "ALL";

  const data = await getAccountingBooksUseCase({ year, month, scope, sourceFilter });

  return <AccountingBooksView data={data} />;
}
