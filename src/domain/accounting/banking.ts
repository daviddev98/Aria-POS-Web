import { buildCsvDocument } from "../sar/exports";
import { formatHondurasDate } from "../sar/dates";
import { DomainError } from "../sar/errors";
import { addMoney, Cents, formatPlainDecimal, subtractMoney } from "../sar/money";

export const HONDURAS_BANKS = [
  "BAC Credomatic",
  "Banco Atlántida",
  "Banco Ficohsa",
  "Banco de Occidente",
  "Banpaís",
  "Banco Davivienda",
  "Banco Promerica",
  "Banco Lafise",
  "Banco Banhcafé",
  "Banco Cuscatlán",
  "Otro banco",
] as const;

export type BankAccountType = "CHEQUES" | "AHORRO" | "PLANILLA";
export type BankTransactionDirection = "INGRESO" | "EGRESO";
export type BankTransactionStatus = "ACTIVA" | "ANULADA";
export type BankReconciliationStatus = "CONCILIADA" | "CON_DIFERENCIA";

export type BankPaymentInstrument =
  | "DEPOSITO"
  | "TRANSFERENCIA"
  | "CHEQUE"
  | "TARJETA_POS"
  | "NOTA_DEBITO_BANCARIA"
  | "NOTA_CREDITO_BANCARIA";

export type BankTransactionCategory =
  | "DEPOSITO_CAJA"
  | "COBRO_CLIENTE"
  | "LIQUIDACION_POS"
  | "TRANSFERENCIA_ENTRADA"
  | "INTERES_BANCARIO"
  | "OTRO_INGRESO"
  | "PAGO_PROVEEDOR"
  | "PAGO_IMPUESTOS_SAR"
  | "PAGO_PLANILLA"
  | "GASTO_OPERATIVO"
  | "COMISION_BANCARIA"
  | "RETIRO_A_CAJA"
  | "TRANSFERENCIA_SALIDA"
  | "OTRO_EGRESO";

export interface BankCategoryPolicy {
  category: BankTransactionCategory;
  direction: BankTransactionDirection;
  label: string;
  counterpartAccountCode: string;
  counterpartLabel: string;
  /** Impacto directo en Estado de Resultados (evitando duplicidad con Ventas/Compras ya contabilizadas). */
  incomeStatementImpact: "FINANCIAL_INCOME" | "FINANCIAL_EXPENSE" | "OPERATING_EXPENSE" | "NONE";
}

export const BANK_CATEGORY_POLICIES: Readonly<Record<BankTransactionCategory, BankCategoryPolicy>> =
  {
    DEPOSITO_CAJA: {
      category: "DEPOSITO_CAJA",
      direction: "INGRESO",
      label: "Depósito desde caja",
      counterpartAccountCode: "1101",
      counterpartLabel: "1101 · Efectivo en caja",
      incomeStatementImpact: "NONE",
    },
    COBRO_CLIENTE: {
      category: "COBRO_CLIENTE",
      direction: "INGRESO",
      label: "Cobro / transferencia de cliente",
      counterpartAccountCode: "1103",
      counterpartLabel: "1103 · Cuentas por cobrar comerciales",
      incomeStatementImpact: "NONE",
    },
    LIQUIDACION_POS: {
      category: "LIQUIDACION_POS",
      direction: "INGRESO",
      label: "Liquidación POS / tarjetas",
      counterpartAccountCode: "1101",
      counterpartLabel: "1101 · Valores por depositar POS",
      incomeStatementImpact: "NONE",
    },
    TRANSFERENCIA_ENTRADA: {
      category: "TRANSFERENCIA_ENTRADA",
      direction: "INGRESO",
      label: "Transferencia recibida (propia)",
      counterpartAccountCode: "1102",
      counterpartLabel: "1102 · Traspaso entre bancos",
      incomeStatementImpact: "NONE",
    },
    INTERES_BANCARIO: {
      category: "INTERES_BANCARIO",
      direction: "INGRESO",
      label: "Intereses bancarios ganados",
      counterpartAccountCode: "4201",
      counterpartLabel: "4201 · Ingresos financieros",
      incomeStatementImpact: "FINANCIAL_INCOME",
    },
    OTRO_INGRESO: {
      category: "OTRO_INGRESO",
      direction: "INGRESO",
      label: "Otro ingreso bancario",
      counterpartAccountCode: "3101",
      counterpartLabel: "3101 · Aportes / otros ingresos",
      incomeStatementImpact: "NONE",
    },
    PAGO_PROVEEDOR: {
      category: "PAGO_PROVEEDOR",
      direction: "EGRESO",
      label: "Pago a proveedor",
      counterpartAccountCode: "2101",
      counterpartLabel: "2101 · Cuentas por pagar",
      incomeStatementImpact: "NONE",
    },
    PAGO_IMPUESTOS_SAR: {
      category: "PAGO_IMPUESTOS_SAR",
      direction: "EGRESO",
      label: "Pago de impuestos SAR (ISV / ISR)",
      counterpartAccountCode: "2103",
      counterpartLabel: "2103 · Impuestos por pagar SAR",
      incomeStatementImpact: "NONE",
    },
    PAGO_PLANILLA: {
      category: "PAGO_PLANILLA",
      direction: "EGRESO",
      label: "Pago de planilla / IHSS / RAP",
      counterpartAccountCode: "5201",
      counterpartLabel: "5201 · Gastos generales y de administración",
      incomeStatementImpact: "OPERATING_EXPENSE",
    },
    GASTO_OPERATIVO: {
      category: "GASTO_OPERATIVO",
      direction: "EGRESO",
      label: "Gasto operativo directo",
      counterpartAccountCode: "5201",
      counterpartLabel: "5201 · Gastos generales y de administración",
      incomeStatementImpact: "OPERATING_EXPENSE",
    },
    COMISION_BANCARIA: {
      category: "COMISION_BANCARIA",
      direction: "EGRESO",
      label: "Comisión / cargo bancario",
      counterpartAccountCode: "5203",
      counterpartLabel: "5203 · Gastos financieros y bancarios",
      incomeStatementImpact: "FINANCIAL_EXPENSE",
    },
    RETIRO_A_CAJA: {
      category: "RETIRO_A_CAJA",
      direction: "EGRESO",
      label: "Retiro hacia efectivo en caja",
      counterpartAccountCode: "1101",
      counterpartLabel: "1101 · Efectivo en caja",
      incomeStatementImpact: "NONE",
    },
    TRANSFERENCIA_SALIDA: {
      category: "TRANSFERENCIA_SALIDA",
      direction: "EGRESO",
      label: "Transferencia enviada (propia)",
      counterpartAccountCode: "1102",
      counterpartLabel: "1102 · Traspaso entre bancos",
      incomeStatementImpact: "NONE",
    },
    OTRO_EGRESO: {
      category: "OTRO_EGRESO",
      direction: "EGRESO",
      label: "Otro egreso bancario",
      counterpartAccountCode: "5201",
      counterpartLabel: "5201 · Otros gastos operativos",
      incomeStatementImpact: "OPERATING_EXPENSE",
    },
  };

export const BANK_CATEGORY_LIST: readonly BankCategoryPolicy[] =
  Object.values(BANK_CATEGORY_POLICIES);

export const BANK_ACCOUNT_TYPE_LABELS: Readonly<Record<BankAccountType, string>> = {
  CHEQUES: "Cuenta de Cheques",
  AHORRO: "Cuenta de Ahorro",
  PLANILLA: "Cuenta de Planilla",
};

export const BANK_INSTRUMENT_LABELS: Readonly<Record<BankPaymentInstrument, string>> = {
  DEPOSITO: "Depósito",
  TRANSFERENCIA: "Transferencia ACH/LBTR",
  CHEQUE: "Cheque",
  TARJETA_POS: "Liquidación POS",
  NOTA_DEBITO_BANCARIA: "Nota de Débito Bancaria",
  NOTA_CREDITO_BANCARIA: "Nota de Crédito Bancaria",
};

export function getBankCategoryPolicy(category: BankTransactionCategory): BankCategoryPolicy {
  return BANK_CATEGORY_POLICIES[category];
}

export function validateBankCategoryDirection(
  category: BankTransactionCategory,
  direction: BankTransactionDirection,
): BankCategoryPolicy {
  const policy = BANK_CATEGORY_POLICIES[category];
  if (policy.direction !== direction) {
    throw new DomainError(
      "INVALID_BANK_TRANSACTION",
      `La categoría "${policy.label}" corresponde a un ${policy.direction === "INGRESO" ? "ingreso (Debe 1102)" : "egreso (Haber 1102)"}.`,
      { field: "category" },
    );
  }
  return policy;
}

export interface BankTransactionInput {
  id: string;
  transactionDate: string; // YYYY-MM-DD
  direction: BankTransactionDirection;
  category: BankTransactionCategory;
  paymentInstrument: BankPaymentInstrument;
  reference?: string | null;
  counterparty?: string | null;
  description: string;
  amountCents: Cents;
  counterpartAccountCode: string;
  isReconciled: boolean;
  reconciledDate?: string | null;
  status: BankTransactionStatus;
  createdAtIso?: string;
}

export interface EvaluatedBankTransaction extends BankTransactionInput {
  /** En contabilidad de bancos (activo 1102): ingreso = Debe, egreso = Haber */
  debitCents: Cents;
  creditCents: Cents;
  runningBalanceCents: Cents;
  accountingEntrySummary: string;
}

export interface BankLedgerSummary {
  openingBalanceCents: Cents;
  totalDepositsInCents: Cents;
  totalWithdrawalsOutCents: Cents;
  bookBalanceCents: Cents;
  reconciledBalanceCents: Cents;
  depositsInTransitCents: Cents;
  checksInTransitCents: Cents;
  activeCount: number;
  reconciledCount: number;
  unreconciledCount: number;
  voidedCount: number;
  rows: EvaluatedBankTransaction[];
}

/**
 * Calcula el Libro Auxiliar de Bancos con saldo corrido en centavos enteros.
 * Los movimientos ANULADOS permanecen visibles para trazabilidad sin alterar saldos.
 */
export function computeBankLedger(
  openingBalanceCents: Cents,
  transactions: ReadonlyArray<BankTransactionInput>,
  options?: { asOfDateIso?: string; bankAccountCode?: string },
): BankLedgerSummary {
  const cutoff = options?.asOfDateIso;
  const accountCode = options?.bankAccountCode ?? "1102";

  const filtered = cutoff
    ? transactions.filter((t) => t.transactionDate <= cutoff)
    : [...transactions];

  const sorted = [...filtered].sort((a, b) => {
    const byDate = a.transactionDate.localeCompare(b.transactionDate);
    if (byDate !== 0) return byDate;
    return (a.createdAtIso ?? a.id).localeCompare(b.createdAtIso ?? b.id);
  });

  let runningBalanceCents = openingBalanceCents;
  let totalDepositsInCents = 0;
  let totalWithdrawalsOutCents = 0;
  let reconciledInCents = 0;
  let reconciledOutCents = 0;
  let depositsInTransitCents = 0;
  let checksInTransitCents = 0;
  let activeCount = 0;
  let reconciledCount = 0;
  let unreconciledCount = 0;
  let voidedCount = 0;

  const rows: EvaluatedBankTransaction[] = [];

  for (const tx of sorted) {
    if (tx.status === "ANULADA") {
      voidedCount += 1;
      rows.push({
        ...tx,
        debitCents: 0,
        creditCents: 0,
        runningBalanceCents,
        accountingEntrySummary: "Movimiento anulado (sin efecto contable)",
      });
      continue;
    }

    activeCount += 1;
    const isIn = tx.direction === "INGRESO";
    const debitCents = isIn ? tx.amountCents : 0;
    const creditCents = isIn ? 0 : tx.amountCents;

    if (isIn) {
      runningBalanceCents = addMoney(runningBalanceCents, tx.amountCents);
      totalDepositsInCents = addMoney(totalDepositsInCents, tx.amountCents);
      if (tx.isReconciled) {
        reconciledInCents = addMoney(reconciledInCents, tx.amountCents);
        reconciledCount += 1;
      } else {
        depositsInTransitCents = addMoney(depositsInTransitCents, tx.amountCents);
        unreconciledCount += 1;
      }
    } else {
      runningBalanceCents = subtractMoney(runningBalanceCents, tx.amountCents);
      totalWithdrawalsOutCents = addMoney(totalWithdrawalsOutCents, tx.amountCents);
      if (tx.isReconciled) {
        reconciledOutCents = addMoney(reconciledOutCents, tx.amountCents);
        reconciledCount += 1;
      } else {
        checksInTransitCents = addMoney(checksInTransitCents, tx.amountCents);
        unreconciledCount += 1;
      }
    }

    const accountingEntrySummary = isIn
      ? `Debe ${accountCode} / Haber ${tx.counterpartAccountCode}`
      : `Debe ${tx.counterpartAccountCode} / Haber ${accountCode}`;

    rows.push({
      ...tx,
      debitCents,
      creditCents,
      runningBalanceCents,
      accountingEntrySummary,
    });
  }

  const reconciledBalanceCents = subtractMoney(
    addMoney(openingBalanceCents, reconciledInCents),
    reconciledOutCents,
  );

  return {
    openingBalanceCents,
    totalDepositsInCents,
    totalWithdrawalsOutCents,
    bookBalanceCents: runningBalanceCents,
    reconciledBalanceCents,
    depositsInTransitCents,
    checksInTransitCents,
    activeCount,
    reconciledCount,
    unreconciledCount,
    voidedCount,
    rows,
  };
}

export interface BankReconciliationInput {
  openingBalanceCents: Cents;
  transactions: ReadonlyArray<BankTransactionInput>;
  statementBalanceCents: Cents;
  cutoffDateIso: string;
  bankAccountCode?: string;
}

export interface BankReconciliationResult {
  cutoffDateIso: string;
  bookBalanceCents: Cents;
  reconciledBalanceCents: Cents;
  statementBalanceCents: Cents;
  depositsInTransitCents: Cents;
  checksInTransitCents: Cents;
  /** Saldo ajustado del banco = Saldo estado de cuenta + Depósitos en tránsito - Cheques/débitos en tránsito */
  adjustedBankBalanceCents: Cents;
  /** Diferencia = Saldo en libros - Saldo ajustado del banco (0 = Conciliada) */
  differenceCents: Cents;
  isBalanced: boolean;
  status: BankReconciliationStatus;
  unreconciledCount: number;
  reconciledCount: number;
}

/**
 * Ejecuta la hoja de trabajo de Conciliación Bancaria contable:
 * Saldo según libros = Saldo estado de cuenta + Depósitos en tránsito - Cheques y cargos en tránsito.
 */
export function calculateBankReconciliation(
  input: BankReconciliationInput,
): BankReconciliationResult {
  const ledger = computeBankLedger(input.openingBalanceCents, input.transactions, {
    asOfDateIso: input.cutoffDateIso,
    bankAccountCode: input.bankAccountCode,
  });

  const adjustedBankBalanceCents = subtractMoney(
    addMoney(input.statementBalanceCents, ledger.depositsInTransitCents),
    ledger.checksInTransitCents,
  );
  const differenceCents = subtractMoney(ledger.bookBalanceCents, adjustedBankBalanceCents);
  const isBalanced = differenceCents === 0;

  return {
    cutoffDateIso: input.cutoffDateIso,
    bookBalanceCents: ledger.bookBalanceCents,
    reconciledBalanceCents: ledger.reconciledBalanceCents,
    statementBalanceCents: input.statementBalanceCents,
    depositsInTransitCents: ledger.depositsInTransitCents,
    checksInTransitCents: ledger.checksInTransitCents,
    adjustedBankBalanceCents,
    differenceCents,
    isBalanced,
    status: isBalanced ? "CONCILIADA" : "CON_DIFERENCIA",
    unreconciledCount: ledger.unreconciledCount,
    reconciledCount: ledger.reconciledCount,
  };
}

export interface BanksOverviewSummary {
  activeAccountsCount: number;
  totalBookBalanceCents: Cents;
  totalReconciledBalanceCents: Cents;
  totalDepositsInTransitCents: Cents;
  totalChecksInTransitCents: Cents;
  totalUnreconciledCount: number;
}

export function summarizeBankAccounts(
  accounts: ReadonlyArray<{ isActive: boolean; ledger: BankLedgerSummary }>,
): BanksOverviewSummary {
  let activeAccountsCount = 0;
  let totalBookBalanceCents = 0;
  let totalReconciledBalanceCents = 0;
  let totalDepositsInTransitCents = 0;
  let totalChecksInTransitCents = 0;
  let totalUnreconciledCount = 0;

  for (const acc of accounts) {
    if (!acc.isActive) continue;
    activeAccountsCount += 1;
    totalBookBalanceCents = addMoney(totalBookBalanceCents, acc.ledger.bookBalanceCents);
    totalReconciledBalanceCents = addMoney(
      totalReconciledBalanceCents,
      acc.ledger.reconciledBalanceCents,
    );
    totalDepositsInTransitCents = addMoney(
      totalDepositsInTransitCents,
      acc.ledger.depositsInTransitCents,
    );
    totalChecksInTransitCents = addMoney(
      totalChecksInTransitCents,
      acc.ledger.checksInTransitCents,
    );
    totalUnreconciledCount += acc.ledger.unreconciledCount;
  }

  return {
    activeAccountsCount,
    totalBookBalanceCents,
    totalReconciledBalanceCents,
    totalDepositsInTransitCents,
    totalChecksInTransitCents,
    totalUnreconciledCount,
  };
}

export function exportBankLedgerCsv(
  accounts: ReadonlyArray<{
    accountCode: string;
    bankName: string;
    accountNumber: string;
    accountType: BankAccountType;
    openingDate: string;
    ledger: BankLedgerSummary;
  }>,
): string {
  const headers = [
    "Código Contable",
    "Banco",
    "Número de Cuenta",
    "Fecha",
    "Tipo",
    "Categoría Contable",
    "Instrumento",
    "Referencia",
    "Contraparte",
    "Descripción",
    "Partida Doble",
    "Ingreso / Debe (L)",
    "Egreso / Haber (L)",
    "Saldo en Libros (L)",
    "Conciliación",
    "Estado",
  ];

  const rows: string[][] = [];

  for (const acc of accounts) {
    rows.push([
      acc.accountCode,
      acc.bankName,
      acc.accountNumber,
      formatHondurasDate(acc.openingDate),
      "APERTURA",
      "Saldo inicial en libros",
      "—",
      "",
      "",
      `Saldo inicial ${BANK_ACCOUNT_TYPE_LABELS[acc.accountType]}`,
      `Saldo apertura ${acc.accountCode}`,
      acc.ledger.openingBalanceCents > 0
        ? formatPlainDecimal(acc.ledger.openingBalanceCents)
        : "0.00",
      "0.00",
      formatPlainDecimal(acc.ledger.openingBalanceCents),
      "CONCILIADO",
      "ACTIVA",
    ]);

    for (const row of acc.ledger.rows) {
      rows.push([
        acc.accountCode,
        acc.bankName,
        acc.accountNumber,
        formatHondurasDate(row.transactionDate),
        row.direction,
        BANK_CATEGORY_POLICIES[row.category].label,
        BANK_INSTRUMENT_LABELS[row.paymentInstrument],
        row.reference ?? "",
        row.counterparty ?? "",
        row.description,
        row.accountingEntrySummary,
        formatPlainDecimal(row.debitCents),
        formatPlainDecimal(row.creditCents),
        formatPlainDecimal(row.runningBalanceCents),
        row.status === "ANULADA"
          ? "ANULADA"
          : row.isReconciled
            ? "CONCILIADO"
            : "EN TRÁNSITO",
        row.status,
      ]);
    }
  }

  return buildCsvDocument(headers, rows);
}
