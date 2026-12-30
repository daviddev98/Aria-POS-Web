import { formatHondurasDate } from "../sar/dates";
import { DomainError } from "../sar/errors";
import { buildCsvDocument } from "../sar/exports";
import { addMoney, Cents, formatPlainDecimal, subtractMoney } from "../sar/money";

export type ChartAccountGroup = "ACTIVO" | "PASIVO" | "PATRIMONIO" | "INGRESO" | "COSTO_GASTO";
export type AccountNormalSide = "DEBIT" | "CREDIT";

export type JournalEntryType = "DIARIO" | "AJUSTE" | "APERTURA" | "CIERRE";
export type JournalEntryStatus = "BORRADOR" | "CONTABILIZADA" | "ANULADA";

export interface ChartAccountDefinition {
  code: string;
  name: string;
  group: ChartAccountGroup;
  normalSide: AccountNormalSide;
}

/**
 * Plan de Cuentas estándar NIIF para las PYMES (JUNTEC Honduras) alineado con
 * Balance General, Estado de Resultados, Balanza de Comprobación, Activo Fijo y Bancos.
 */
export const HONDURAS_CHART_OF_ACCOUNTS: readonly ChartAccountDefinition[] = [
  // 1xxx Activos
  { code: "1101", name: "Efectivo en caja", group: "ACTIVO", normalSide: "DEBIT" },
  { code: "1102", name: "Bancos — cuentas bancarias", group: "ACTIVO", normalSide: "DEBIT" },
  { code: "1103", name: "Cuentas por cobrar comerciales", group: "ACTIVO", normalSide: "DEBIT" },
  { code: "1104", name: "Inventarios de mercadería", group: "ACTIVO", normalSide: "DEBIT" },
  { code: "1105", name: "Crédito fiscal ISV", group: "ACTIVO", normalSide: "DEBIT" },
  {
    code: "1106",
    name: "Gastos pagados por anticipado y otros activos corrientes",
    group: "ACTIVO",
    normalSide: "DEBIT",
  },
  {
    code: "1201",
    name: "Propiedad, planta y equipo (costo histórico)",
    group: "ACTIVO",
    normalSide: "DEBIT",
  },
  {
    code: "1209",
    name: "Depreciación acumulada de PPE",
    group: "ACTIVO",
    normalSide: "CREDIT",
  },

  // 2xxx Pasivos
  {
    code: "2101",
    name: "Cuentas por pagar a proveedores (corrientes)",
    group: "PASIVO",
    normalSide: "CREDIT",
  },
  {
    code: "2102",
    name: "Porción corriente de cuentas por pagar al crédito",
    group: "PASIVO",
    normalSide: "CREDIT",
  },
  { code: "2103", name: "ISV por pagar al SAR", group: "PASIVO", normalSide: "CREDIT" },
  { code: "2104", name: "ISR por pagar estimado", group: "PASIVO", normalSide: "CREDIT" },
  {
    code: "2105",
    name: "Obligaciones laborales por pagar (IHSS, RAP, aguinaldo, 14.º mes)",
    group: "PASIVO",
    normalSide: "CREDIT",
  },
  {
    code: "2201",
    name: "Cuentas por pagar al crédito a largo plazo",
    group: "PASIVO",
    normalSide: "CREDIT",
  },

  // 3xxx Patrimonio
  {
    code: "3101",
    name: "Capital social suscrito y pagado",
    group: "PATRIMONIO",
    normalSide: "CREDIT",
  },
  {
    code: "3201",
    name: "Reserva legal (Art. 32 Código de Comercio)",
    group: "PATRIMONIO",
    normalSide: "CREDIT",
  },
  {
    code: "3301",
    name: "Resultados acumulados de ejercicios anteriores",
    group: "PATRIMONIO",
    normalSide: "CREDIT",
  },

  // 4xxx Ingresos
  {
    code: "4101",
    name: "Ventas netas de mercadería y servicios",
    group: "INGRESO",
    normalSide: "CREDIT",
  },
  {
    code: "4201",
    name: "Ingresos financieros (intereses bancarios)",
    group: "INGRESO",
    normalSide: "CREDIT",
  },
  {
    code: "4202",
    name: "Otros ingresos operativos",
    group: "INGRESO",
    normalSide: "CREDIT",
  },

  // 5xxx Costos y Gastos
  { code: "5101", name: "Costo de ventas", group: "COSTO_GASTO", normalSide: "DEBIT" },
  {
    code: "5201",
    name: "Gastos generales y de administración",
    group: "COSTO_GASTO",
    normalSide: "DEBIT",
  },
  {
    code: "5202",
    name: "Gasto por depreciación de activos fijos",
    group: "COSTO_GASTO",
    normalSide: "DEBIT",
  },
  {
    code: "5203",
    name: "Gastos financieros y comisiones bancarias",
    group: "COSTO_GASTO",
    normalSide: "DEBIT",
  },
  {
    code: "5204",
    name: "Sueldos, salarios y cargas sociales (IHSS, RAP, aguinaldo, 14.º)",
    group: "COSTO_GASTO",
    normalSide: "DEBIT",
  },
  {
    code: "5205",
    name: "Alquileres, energía eléctrica y servicios públicos",
    group: "COSTO_GASTO",
    normalSide: "DEBIT",
  },
  {
    code: "5301",
    name: "Gasto por Impuesto Sobre la Renta (ISR)",
    group: "COSTO_GASTO",
    normalSide: "DEBIT",
  },
];

const ACCOUNT_MAP: Readonly<Record<string, ChartAccountDefinition>> = Object.fromEntries(
  HONDURAS_CHART_OF_ACCOUNTS.map((a) => [a.code, a]),
);

export const JOURNAL_ENTRY_TYPE_LABELS: Readonly<Record<JournalEntryType, string>> = {
  DIARIO: "Partida de Diario",
  AJUSTE: "Partida de Ajuste",
  APERTURA: "Partida de Apertura",
  CIERRE: "Partida de Cierre",
};

export interface JournalEntryTemplate {
  id: string;
  label: string;
  entryType: JournalEntryType;
  description: string;
  lines: ReadonlyArray<{
    accountCode: string;
    memo: string;
    side: "DEBIT" | "CREDIT";
  }>;
}

export const JOURNAL_ENTRY_TEMPLATES: readonly JournalEntryTemplate[] = [
  {
    id: "provision_aguinaldo",
    label: "Provisión mensual aguinaldo y 14.º mes",
    entryType: "AJUSTE",
    description: "Provisión mensual de beneficios laborales (aguinaldo y 14.º mes)",
    lines: [
      { accountCode: "5204", memo: "Gasto provisión aguinaldo y 14.º mes", side: "DEBIT" },
      { accountCode: "2105", memo: "Pasivo laboral acumulado por pagar", side: "CREDIT" },
    ],
  },
  {
    id: "pago_servicios_banco",
    label: "Pago de alquiler o energía por banco",
    entryType: "DIARIO",
    description: "Pago de alquiler comercial y servicios públicos del mes",
    lines: [
      { accountCode: "5205", memo: "Alquiler y servicios públicos del mes", side: "DEBIT" },
      { accountCode: "1102", memo: "Transferencia / cheque desde banco", side: "CREDIT" },
    ],
  },
  {
    id: "gasto_anticipado",
    label: "Seguro o gasto pagado por anticipado",
    entryType: "DIARIO",
    description: "Registro de póliza de seguro anual pagada por anticipado",
    lines: [
      { accountCode: "1106", memo: "Póliza pagada por anticipado (12 meses)", side: "DEBIT" },
      { accountCode: "1102", memo: "Desembolso desde cuenta bancaria", side: "CREDIT" },
    ],
  },
  {
    id: "amortizacion_anticipado",
    label: "Amortización mensual de gasto anticipado",
    entryType: "AJUSTE",
    description: "Amortización mensual de seguro / gasto pagado por anticipado",
    lines: [
      { accountCode: "5201", memo: "Gasto devengado del mes", side: "DEBIT" },
      { accountCode: "1106", memo: "Disminución de gasto pagado por anticipado", side: "CREDIT" },
    ],
  },
  {
    id: "reserva_legal",
    label: "Apropiación de Reserva Legal (Art. 32 C.Com.)",
    entryType: "CIERRE",
    description: "Traslado del 5 % de utilidad a Reserva Legal (Art. 32 Código de Comercio)",
    lines: [
      { accountCode: "3301", memo: "Apropiación de resultados acumulados", side: "DEBIT" },
      { accountCode: "3201", memo: "Incremento Reserva Legal", side: "CREDIT" },
    ],
  },
];

export function getChartAccount(code: string): ChartAccountDefinition | null {
  return ACCOUNT_MAP[code.trim()] ?? null;
}

export function requireChartAccount(code: string): ChartAccountDefinition {
  const account = getChartAccount(code);
  if (!account) {
    throw new DomainError(
      "INVALID_JOURNAL_ENTRY",
      `La cuenta contable "${code}" no existe en el Plan de Cuentas NIIF PYMES de Aria.`,
      { field: "accountCode" },
    );
  }
  return account;
}

export function formatJournalEntryNumber(year: number, sequenceNumber: number): string {
  return `P-${year}-${String(sequenceNumber).padStart(4, "0")}`;
}

export interface JournalLineInput {
  accountCode: string;
  memo?: string | null;
  debitCents: Cents;
  creditCents: Cents;
}

export interface ValidatedJournalLine {
  lineNumber: number;
  accountCode: string;
  accountName: string;
  accountGroup: ChartAccountGroup;
  memo: string | null;
  debitCents: Cents;
  creditCents: Cents;
}

export interface EvaluatedJournalEntryTotals {
  lines: ValidatedJournalLine[];
  totalDebitCents: Cents;
  totalCreditCents: Cents;
  differenceCents: Cents;
  isBalanced: boolean;
}

/**
 * Valida una partida contable de partida doble:
 * - Al menos 2 líneas con cuentas válidas del Plan Contable.
 * - Cada línea debe tener monto positivo exclusivamente en Debe o en Haber (nunca ambos, nunca cero).
 * - Total Debe === Total Haber (> 0) para contabilizar.
 */
export function validateJournalEntryLines(
  rawLines: ReadonlyArray<JournalLineInput>,
  options?: { requireBalanced?: boolean },
): EvaluatedJournalEntryTotals {
  const requireBalanced = options?.requireBalanced ?? true;

  if (rawLines.length < 2) {
    throw new DomainError(
      "INVALID_JOURNAL_ENTRY",
      "Una partida contable debe tener al menos 2 líneas (Debe y Haber).",
      { field: "lines" },
    );
  }

  let totalDebitCents = 0;
  let totalCreditCents = 0;
  const validatedLines: ValidatedJournalLine[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i]!;
    const account = requireChartAccount(raw.accountCode);

    if (
      !Number.isSafeInteger(raw.debitCents) ||
      !Number.isSafeInteger(raw.creditCents) ||
      raw.debitCents < 0 ||
      raw.creditCents < 0
    ) {
      throw new DomainError(
        "INVALID_JOURNAL_ENTRY",
        `Línea #${i + 1}: los montos de Debe y Haber deben ser enteros no negativos.`,
        { field: "lines" },
      );
    }

    if (raw.debitCents > 0 && raw.creditCents > 0) {
      throw new DomainError(
        "INVALID_JOURNAL_ENTRY",
        `Línea #${i + 1} (${account.code}): ingrese monto solo en Debe o solo en Haber, no en ambos.`,
        { field: "lines" },
      );
    }

    if (raw.debitCents === 0 && raw.creditCents === 0) {
      throw new DomainError(
        "INVALID_JOURNAL_ENTRY",
        `Línea #${i + 1} (${account.code}): el monto debe ser mayor que cero.`,
        { field: "lines" },
      );
    }

    totalDebitCents = addMoney(totalDebitCents, raw.debitCents);
    totalCreditCents = addMoney(totalCreditCents, raw.creditCents);

    validatedLines.push({
      lineNumber: i + 1,
      accountCode: account.code,
      accountName: account.name,
      accountGroup: account.group,
      memo: raw.memo?.trim() || null,
      debitCents: raw.debitCents,
      creditCents: raw.creditCents,
    });
  }

  const differenceCents = subtractMoney(totalDebitCents, totalCreditCents);
  const isBalanced = differenceCents === 0 && totalDebitCents > 0;

  if (requireBalanced && !isBalanced) {
    throw new DomainError(
      "JOURNAL_ENTRY_UNBALANCED",
      `La partida está descuadrada: Debe L ${formatPlainDecimal(totalDebitCents)} vs. Haber L ${formatPlainDecimal(totalCreditCents)} (diferencia L ${formatPlainDecimal(Math.abs(differenceCents))}).`,
      { field: "lines" },
    );
  }

  return {
    lines: validatedLines,
    totalDebitCents,
    totalCreditCents,
    differenceCents,
    isBalanced,
  };
}

/**
 * Genera las líneas invertidas (Debe <-> Haber) para crear una contra-partida de reversión.
 */
export function buildReversalLines(
  lines: ReadonlyArray<JournalLineInput>,
): JournalLineInput[] {
  return lines.map((line) => ({
    accountCode: line.accountCode,
    memo: line.memo ? `Reversión: ${line.memo}` : "Contra-partida de reversión",
    debitCents: line.creditCents,
    creditCents: line.debitCents,
  }));
}

export interface PostedJournalEntryForLedger {
  entryNumber: string;
  entryDate: string;
  entryType: JournalEntryType;
  status: JournalEntryStatus;
  description: string;
  reference?: string | null;
  lines: ReadonlyArray<{
    accountCode: string;
    accountName: string;
    memo?: string | null;
    debitCents: Cents;
    creditCents: Cents;
  }>;
}

export interface AccountLedgerBalance {
  code: string;
  name: string;
  group: ChartAccountGroup;
  normalSide: AccountNormalSide;
  totalDebitCents: Cents;
  totalCreditCents: Cents;
  /** Saldo con signo según la naturaleza natural de la cuenta (DEBIT => debe-haber, CREDIT => haber-debe) */
  naturalBalanceCents: Cents;
  movementCount: number;
}

/**
 * Mayoriza las partidas CONTABILIZADAS por cuenta del Plan de Cuentas (opcionalmente filtradas por rango de fechas).
 */
export function computeJournalAccountBalances(
  entries: ReadonlyArray<PostedJournalEntryForLedger>,
  options?: { fromDateIso?: string; toDateIso?: string },
): AccountLedgerBalance[] {
  const accum = new Map<
    string,
    { debit: Cents; credit: Cents; count: number }
  >();

  for (const entry of entries) {
    if (entry.status !== "CONTABILIZADA") continue;
    if (options?.fromDateIso && entry.entryDate < options.fromDateIso) continue;
    if (options?.toDateIso && entry.entryDate > options.toDateIso) continue;

    for (const line of entry.lines) {
      const current = accum.get(line.accountCode) ?? { debit: 0, credit: 0, count: 0 };
      current.debit = addMoney(current.debit, line.debitCents);
      current.credit = addMoney(current.credit, line.creditCents);
      current.count += 1;
      accum.set(line.accountCode, current);
    }
  }

  return HONDURAS_CHART_OF_ACCOUNTS.map((acc) => {
    const totals = accum.get(acc.code) ?? { debit: 0, credit: 0, count: 0 };
    const naturalBalanceCents =
      acc.normalSide === "DEBIT"
        ? subtractMoney(totals.debit, totals.credit)
        : subtractMoney(totals.credit, totals.debit);
    return {
      code: acc.code,
      name: acc.name,
      group: acc.group,
      normalSide: acc.normalSide,
      totalDebitCents: totals.debit,
      totalCreditCents: totals.credit,
      naturalBalanceCents,
      movementCount: totals.count,
    };
  });
}

export interface JournalOverviewSummary {
  postedCount: number;
  draftCount: number;
  voidedCount: number;
  totalPostedDebitCents: Cents;
  totalPostedCreditCents: Cents;
  allPostedBalanced: boolean;
}

export function summarizeJournalEntries(
  entries: ReadonlyArray<{
    status: JournalEntryStatus;
    totalDebitCents: Cents;
    totalCreditCents: Cents;
  }>,
): JournalOverviewSummary {
  let postedCount = 0;
  let draftCount = 0;
  let voidedCount = 0;
  let totalPostedDebitCents = 0;
  let totalPostedCreditCents = 0;

  for (const e of entries) {
    if (e.status === "CONTABILIZADA") {
      postedCount += 1;
      totalPostedDebitCents = addMoney(totalPostedDebitCents, e.totalDebitCents);
      totalPostedCreditCents = addMoney(totalPostedCreditCents, e.totalCreditCents);
    } else if (e.status === "BORRADOR") {
      draftCount += 1;
    } else {
      voidedCount += 1;
    }
  }

  return {
    postedCount,
    draftCount,
    voidedCount,
    totalPostedDebitCents,
    totalPostedCreditCents,
    allPostedBalanced: totalPostedDebitCents === totalPostedCreditCents,
  };
}

export function exportJournalEntriesCsv(
  entries: ReadonlyArray<PostedJournalEntryForLedger>,
): string {
  const headers = [
    "N.º Partida",
    "Fecha",
    "Tipo",
    "Estado",
    "Referencia",
    "Concepto General",
    "Código Cuenta",
    "Cuenta Contable",
    "Detalle Línea",
    "Debe (L)",
    "Haber (L)",
  ];

  const rows: string[][] = [];
  for (const entry of entries) {
    for (const line of entry.lines) {
      rows.push([
        entry.entryNumber,
        formatHondurasDate(entry.entryDate),
        JOURNAL_ENTRY_TYPE_LABELS[entry.entryType],
        entry.status,
        entry.reference ?? "",
        entry.description,
        line.accountCode,
        line.accountName,
        line.memo ?? "",
        line.debitCents > 0 ? formatPlainDecimal(line.debitCents) : "0.00",
        line.creditCents > 0 ? formatPlainDecimal(line.creditCents) : "0.00",
      ]);
    }
  }

  return buildCsvDocument(headers, rows);
}
