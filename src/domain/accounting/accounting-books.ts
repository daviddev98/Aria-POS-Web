import { formatHondurasDate } from "../sar/dates";
import { buildCsvDocument } from "../sar/exports";
import { addMoney, Cents, formatPlainDecimal, subtractMoney } from "../sar/money";
import {
  AccountNormalSide,
  ChartAccountGroup,
  getChartAccount,
  HONDURAS_CHART_OF_ACCOUNTS,
} from "./journal-entries";

export type AccountingBookSource =
  | "MANUAL"
  | "VENTA"
  | "NOTA_CREDITO"
  | "NOTA_DEBITO"
  | "COMPRA"
  | "COBRO_CXC"
  | "PAGO_CXP"
  | "BANCO"
  | "DEPRECIACION";

export const ACCOUNTING_BOOK_SOURCE_LABELS: Readonly<Record<AccountingBookSource, string>> = {
  MANUAL: "Partida Manual",
  VENTA: "Facturación POS",
  NOTA_CREDITO: "Nota de Crédito (07)",
  NOTA_DEBITO: "Nota de Débito (08)",
  COMPRA: "Compras / DMC",
  COBRO_CXC: "Cobro CxC",
  PAGO_CXP: "Pago CxP",
  BANCO: "Movimiento Bancario",
  DEPRECIACION: "Depreciación PPE",
};

export interface RawBookEntryLine {
  accountCode: string;
  accountName?: string;
  memo?: string | null;
  debitCents: Cents;
  creditCents: Cents;
}

export interface RawBookEntry {
  id: string;
  entryDate: string; // YYYY-MM-DD
  sortKey: string;
  reference: string;
  source: AccountingBookSource;
  description: string;
  lines: readonly RawBookEntryLine[];
}

export interface BookEntryLine {
  accountCode: string;
  accountName: string;
  memo: string | null;
  debitCents: Cents;
  creditCents: Cents;
}

export interface GeneralJournalEntry {
  id: string;
  seatNumber: number;
  seatCode: string; // AS-0001
  entryDate: string;
  reference: string;
  source: AccountingBookSource;
  sourceLabel: string;
  description: string;
  lines: BookEntryLine[];
  totalDebitCents: Cents;
  totalCreditCents: Cents;
  isBalanced: boolean;
}

export interface GeneralJournalBook {
  entries: GeneralJournalEntry[];
  entryCount: number;
  lineCount: number;
  totalDebitCents: Cents;
  totalCreditCents: Cents;
  isBalanced: boolean;
}

export interface GeneralLedgerMovement {
  entryId: string;
  entryDate: string;
  seatNumber: number;
  seatCode: string;
  reference: string;
  source: AccountingBookSource;
  description: string;
  memo: string | null;
  debitCents: Cents;
  creditCents: Cents;
  runningBalanceCents: Cents;
}

export interface GeneralLedgerAccountCard {
  code: string;
  name: string;
  group: ChartAccountGroup;
  normalSide: AccountNormalSide;
  openingBalanceCents: Cents;
  periodDebitCents: Cents;
  periodCreditCents: Cents;
  closingBalanceCents: Cents;
  movements: GeneralLedgerMovement[];
}

export interface GeneralLedgerBook {
  accounts: GeneralLedgerAccountCard[];
  activeAccountsCount: number;
  totalPeriodDebitCents: Cents;
  totalPeriodCreditCents: Cents;
  isBalanced: boolean;
}

export interface AccountingBooksResult {
  journal: GeneralJournalBook;
  ledger: GeneralLedgerBook;
}

function resolveAccountMeta(code: string, fallbackName?: string): {
  code: string;
  name: string;
  group: ChartAccountGroup;
  normalSide: AccountNormalSide;
} {
  // Normalizar subcuentas bancarias 1102-XX a la cuenta mayor 1102
  const normalizedCode = code.startsWith("1102-") ? "1102" : code.trim();
  const def = getChartAccount(normalizedCode);
  if (def) {
    return def;
  }
  return {
    code: normalizedCode,
    name: fallbackName ?? `Cuenta ${normalizedCode}`,
    group: normalizedCode.startsWith("2")
      ? "PASIVO"
      : normalizedCode.startsWith("3")
        ? "PATRIMONIO"
        : normalizedCode.startsWith("4")
          ? "INGRESO"
          : normalizedCode.startsWith("5")
            ? "COSTO_GASTO"
            : "ACTIVO",
    normalSide:
      normalizedCode.startsWith("2") ||
      normalizedCode.startsWith("3") ||
      normalizedCode.startsWith("4")
        ? "CREDIT"
        : "DEBIT",
  };
}

function applyNaturalDelta(
  normalSide: AccountNormalSide,
  currentBalanceCents: Cents,
  debitCents: Cents,
  creditCents: Cents,
): Cents {
  if (normalSide === "DEBIT") {
    return subtractMoney(addMoney(currentBalanceCents, debitCents), creditCents);
  }
  return subtractMoney(addMoney(currentBalanceCents, creditCents), debitCents);
}

/**
 * Construye el Libro Diario General y el Libro Mayor General de forma determinista
 * conforme al Código de Comercio de Honduras (Art. 430–442) y NIIF para las PYMES.
 *
 * - Asientos previos a `periodStartIso` alimentan el saldo anterior del Libro Mayor
 *   para cuentas permanentes (Activo, Pasivo, Patrimonio).
 * - Asientos dentro de `[periodStartIso, periodEndIso]` integran el Libro Diario
 *   con numeración correlativa y alimentan cada tarjeta del Libro Mayor con saldo corrido.
 */
export function buildAccountingBooks(input: {
  entries: ReadonlyArray<RawBookEntry>;
  periodStartIso: string;
  periodEndIso: string;
  sourceFilter?: "ALL" | "MANUAL" | "OPERATIONAL";
  initialOpeningBalances?: Readonly<Record<string, Cents>>;
}): AccountingBooksResult {
  const sourceFilter = input.sourceFilter ?? "ALL";

  const filteredEntries = input.entries.filter((e) => {
    if (e.entryDate > input.periodEndIso) return false;
    if (sourceFilter === "MANUAL" && e.source !== "MANUAL") return false;
    if (sourceFilter === "OPERATIONAL" && e.source === "MANUAL") return false;
    return true;
  });

  const sorted = [...filteredEntries].sort((a, b) => {
    const byDate = a.entryDate.localeCompare(b.entryDate);
    if (byDate !== 0) return byDate;
    return a.sortKey.localeCompare(b.sortKey);
  });

  // Inicializar mapa de cuentas del Libro Mayor con el catálogo NIIF PYMES
  const ledgerMap = new Map<
    string,
    {
      code: string;
      name: string;
      group: ChartAccountGroup;
      normalSide: AccountNormalSide;
      openingBalanceCents: Cents;
      periodDebitCents: Cents;
      periodCreditCents: Cents;
      runningBalanceCents: Cents;
      movements: GeneralLedgerMovement[];
    }
  >();

  for (const acc of HONDURAS_CHART_OF_ACCOUNTS) {
    const initBal = input.initialOpeningBalances?.[acc.code] ?? 0;
    ledgerMap.set(acc.code, {
      code: acc.code,
      name: acc.name,
      group: acc.group,
      normalSide: acc.normalSide,
      openingBalanceCents: initBal,
      periodDebitCents: 0,
      periodCreditCents: 0,
      runningBalanceCents: initBal,
      movements: [],
    });
  }

  const ensureAccount = (code: string, fallbackName?: string) => {
    const meta = resolveAccountMeta(code, fallbackName);
    let card = ledgerMap.get(meta.code);
    if (!card) {
      card = {
        ...meta,
        openingBalanceCents: 0,
        periodDebitCents: 0,
        periodCreditCents: 0,
        runningBalanceCents: 0,
        movements: [],
      };
      ledgerMap.set(meta.code, card);
    }
    return card;
  };

  // 1. Acumular asientos anteriores al período en el saldo anterior de cuentas permanentes (1xxx-3xxx)
  for (const entry of sorted) {
    if (entry.entryDate >= input.periodStartIso) continue;
    for (const rawLine of entry.lines) {
      if (rawLine.debitCents === 0 && rawLine.creditCents === 0) continue;
      const card = ensureAccount(rawLine.accountCode, rawLine.accountName);
      if (card.group === "ACTIVO" || card.group === "PASIVO" || card.group === "PATRIMONIO") {
        card.openingBalanceCents = applyNaturalDelta(
          card.normalSide,
          card.openingBalanceCents,
          rawLine.debitCents,
          rawLine.creditCents,
        );
        card.runningBalanceCents = card.openingBalanceCents;
      }
    }
  }

  // 2. Construir asientos del Libro Diario del período y postear cada línea al Libro Mayor
  const journalEntries: GeneralJournalEntry[] = [];
  let journalTotalDebitCents = 0;
  let journalTotalCreditCents = 0;
  let lineCount = 0;
  let seatCounter = 0;

  for (const entry of sorted) {
    if (entry.entryDate < input.periodStartIso) continue;

    const cleanLines: BookEntryLine[] = [];
    let entryDebit = 0;
    let entryCredit = 0;

    for (const rawLine of entry.lines) {
      if (rawLine.debitCents === 0 && rawLine.creditCents === 0) continue;
      const meta = resolveAccountMeta(rawLine.accountCode, rawLine.accountName);
      cleanLines.push({
        accountCode: meta.code,
        accountName: meta.name,
        memo: rawLine.memo?.trim() || null,
        debitCents: rawLine.debitCents,
        creditCents: rawLine.creditCents,
      });
      entryDebit = addMoney(entryDebit, rawLine.debitCents);
      entryCredit = addMoney(entryCredit, rawLine.creditCents);
    }

    if (cleanLines.length === 0) continue;

    seatCounter += 1;
    const seatCode = `AS-${String(seatCounter).padStart(4, "0")}`;

    journalEntries.push({
      id: entry.id,
      seatNumber: seatCounter,
      seatCode,
      entryDate: entry.entryDate,
      reference: entry.reference,
      source: entry.source,
      sourceLabel: ACCOUNTING_BOOK_SOURCE_LABELS[entry.source],
      description: entry.description,
      lines: cleanLines,
      totalDebitCents: entryDebit,
      totalCreditCents: entryCredit,
      isBalanced: entryDebit === entryCredit,
    });

    journalTotalDebitCents = addMoney(journalTotalDebitCents, entryDebit);
    journalTotalCreditCents = addMoney(journalTotalCreditCents, entryCredit);
    lineCount += cleanLines.length;

    // Mayorizar cada línea en su tarjeta de cuenta
    for (const line of cleanLines) {
      const card = ensureAccount(line.accountCode, line.accountName);
      card.periodDebitCents = addMoney(card.periodDebitCents, line.debitCents);
      card.periodCreditCents = addMoney(card.periodCreditCents, line.creditCents);
      card.runningBalanceCents = applyNaturalDelta(
        card.normalSide,
        card.runningBalanceCents,
        line.debitCents,
        line.creditCents,
      );
      card.movements.push({
        entryId: entry.id,
        entryDate: entry.entryDate,
        seatNumber: seatCounter,
        seatCode,
        reference: entry.reference,
        source: entry.source,
        description: entry.description,
        memo: line.memo,
        debitCents: line.debitCents,
        creditCents: line.creditCents,
        runningBalanceCents: card.runningBalanceCents,
      });
    }
  }

  const accounts: GeneralLedgerAccountCard[] = [...ledgerMap.values()]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((c) => ({
      code: c.code,
      name: c.name,
      group: c.group,
      normalSide: c.normalSide,
      openingBalanceCents: c.openingBalanceCents,
      periodDebitCents: c.periodDebitCents,
      periodCreditCents: c.periodCreditCents,
      closingBalanceCents: c.runningBalanceCents,
      movements: c.movements,
    }));

  let totalPeriodDebitCents = 0;
  let totalPeriodCreditCents = 0;
  let activeAccountsCount = 0;
  for (const acc of accounts) {
    totalPeriodDebitCents = addMoney(totalPeriodDebitCents, acc.periodDebitCents);
    totalPeriodCreditCents = addMoney(totalPeriodCreditCents, acc.periodCreditCents);
    if (acc.movements.length > 0 || acc.openingBalanceCents !== 0) {
      activeAccountsCount += 1;
    }
  }

  return {
    journal: {
      entries: journalEntries,
      entryCount: journalEntries.length,
      lineCount,
      totalDebitCents: journalTotalDebitCents,
      totalCreditCents: journalTotalCreditCents,
      isBalanced: journalTotalDebitCents === journalTotalCreditCents,
    },
    ledger: {
      accounts,
      activeAccountsCount,
      totalPeriodDebitCents,
      totalPeriodCreditCents,
      isBalanced: totalPeriodDebitCents === totalPeriodCreditCents,
    },
  };
}

export function exportGeneralJournalCsv(input: {
  companyName: string;
  rtn: string;
  periodLabel: string;
  journal: GeneralJournalBook;
}): string {
  const headers = [
    "Asiento",
    "Fecha",
    "Origen",
    "Referencia",
    "Concepto",
    "Código Cuenta",
    "Cuenta Contable",
    "Detalle",
    "Debe (L)",
    "Haber (L)",
  ];

  const rows: string[][] = [
    ["LIBRO DIARIO GENERAL", "", input.companyName, `RTN: ${input.rtn}`, input.periodLabel, "", "", "", "", ""],
  ];

  for (const entry of input.journal.entries) {
    for (const line of entry.lines) {
      rows.push([
        entry.seatCode,
        formatHondurasDate(entry.entryDate),
        entry.sourceLabel,
        entry.reference,
        entry.description,
        line.accountCode,
        line.accountName,
        line.memo ?? "",
        line.debitCents > 0 ? formatPlainDecimal(line.debitCents) : "0.00",
        line.creditCents > 0 ? formatPlainDecimal(line.creditCents) : "0.00",
      ]);
    }
  }

  rows.push([
    "SUMAS IGUALES",
    "",
    "",
    "",
    `${input.journal.entryCount} asiento(s)`,
    "",
    "",
    input.journal.isBalanced ? "CUADRADO" : "DESCUADRADO",
    formatPlainDecimal(input.journal.totalDebitCents),
    formatPlainDecimal(input.journal.totalCreditCents),
  ]);

  return buildCsvDocument(headers, rows);
}

export function exportGeneralLedgerCsv(input: {
  companyName: string;
  rtn: string;
  periodLabel: string;
  ledger: GeneralLedgerBook;
}): string {
  const headers = [
    "Código Cuenta",
    "Cuenta Contable",
    "Grupo",
    "Fecha",
    "Asiento",
    "Referencia",
    "Concepto",
    "Debe (L)",
    "Haber (L)",
    "Saldo Acumulado (L)",
  ];

  const rows: string[][] = [
    ["LIBRO MAYOR GENERAL", input.companyName, `RTN: ${input.rtn}`, "", "", "", input.periodLabel, "", "", ""],
  ];

  for (const acc of input.ledger.accounts) {
    if (acc.movements.length === 0 && acc.openingBalanceCents === 0) continue;
    rows.push([
      acc.code,
      acc.name,
      acc.group,
      "",
      "APERTURA",
      "",
      "Saldo anterior al inicio del período",
      "0.00",
      "0.00",
      formatPlainDecimal(acc.openingBalanceCents),
    ]);
    for (const mov of acc.movements) {
      rows.push([
        acc.code,
        acc.name,
        acc.group,
        formatHondurasDate(mov.entryDate),
        mov.seatCode,
        mov.reference,
        mov.memo ? `${mov.description} — ${mov.memo}` : mov.description,
        mov.debitCents > 0 ? formatPlainDecimal(mov.debitCents) : "0.00",
        mov.creditCents > 0 ? formatPlainDecimal(mov.creditCents) : "0.00",
        formatPlainDecimal(mov.runningBalanceCents),
      ]);
    }
    rows.push([
      acc.code,
      `TOTAL ${acc.name}`,
      acc.group,
      "",
      "CIERRE",
      "",
      "Totales del período y saldo final",
      formatPlainDecimal(acc.periodDebitCents),
      formatPlainDecimal(acc.periodCreditCents),
      formatPlainDecimal(acc.closingBalanceCents),
    ]);
  }

  return buildCsvDocument(headers, rows);
}
