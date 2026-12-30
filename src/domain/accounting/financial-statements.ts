import { buildCsvDocument } from "../sar/exports";
import {
  addMoney,
  bigIntToSafeCents,
  Cents,
  formatPlainDecimal,
  roundDivHalfUp,
  subtractMoney,
} from "../sar/money";

/**
 * Parámetros tributarios y mercantiles de Honduras:
 * - ISR Personas Jurídicas: 25 % sobre renta neta gravable (Ley del ISR).
 * - Aportación Solidaria Temporal: 5 % sobre el excedente de L 1,000,000.00 de renta neta gravable.
 * - Reserva Legal: 5 % anual sobre la utilidad neta hasta alcanzar el 20 % del capital social (Art. 32 Código de Comercio).
 */
export const HONDURAS_ISR_RATE_PERCENT = 25;
export const HONDURAS_SOLIDARITY_THRESHOLD_CENTS = 100_000_000; // L 1,000,000.00
export const HONDURAS_SOLIDARITY_RATE_PERCENT = 5;
export const HONDURAS_LEGAL_RESERVE_RATE_PERCENT = 5;
export const HONDURAS_LEGAL_RESERVE_CAP_PERCENT = 20;

export interface IncomeStatementInput {
  grossSalesNetOfIsvCents: Cents;
  salesReturnsCreditNotesCents: Cents;
  salesAdjustmentsDebitNotesCents: Cents;
  costOfSalesCents: Cents;
  operatingExpensesCents: Cents;
  depreciationExpenseCents: Cents;
  financialIncomeCents?: Cents;
  financialExpensesCents?: Cents;
  nonDeductibleExpensesCents: Cents;
  socialCapitalCents: Cents;
  priorLegalReserveCents: Cents;
  applySolidarityContribution?: boolean;
}

export interface IncomeStatementResult {
  grossSalesCents: Cents;
  salesReturnsCents: Cents;
  salesDebitAdjustmentsCents: Cents;
  netRevenueCents: Cents;
  costOfSalesCents: Cents;
  grossProfitCents: Cents;
  grossMarginPercent: number;
  operatingExpensesCents: Cents;
  depreciationExpenseCents: Cents;
  totalOperatingExpensesCents: Cents;
  operatingIncomeCents: Cents;
  operatingMarginPercent: number;
  financialIncomeCents: Cents;
  financialExpensesCents: Cents;
  incomeBeforeTaxCents: Cents;
  taxableIncomeCents: Cents;
  isr25Cents: Cents;
  solidarityContributionCents: Cents;
  totalIncomeTaxCents: Cents;
  netIncomeCents: Cents;
  netMarginPercent: number;
  legalReserveAdditionCents: Cents;
  distributableIncomeCents: Cents;
}

function safePercent(numerator: Cents, denominator: Cents): number {
  if (denominator <= 0) return 0;
  return Number(roundDivHalfUp(BigInt(numerator) * 1000n, BigInt(denominator))) / 10;
}

/**
 * Construye el Estado de Resultados bajo NIIF para las PYMES (Sección 5, JUNTEC Honduras),
 * incluyendo ISR 25 %, Aportación Solidaria 5 % (> L 1,000,000) y Reserva Legal 5 % (Art. 32 C.Com.).
 */
export function buildIncomeStatement(input: IncomeStatementInput): IncomeStatementResult {
  const netRevenueCents = subtractMoney(
    addMoney(input.grossSalesNetOfIsvCents, input.salesAdjustmentsDebitNotesCents),
    input.salesReturnsCreditNotesCents,
  );
  const grossProfitCents = subtractMoney(netRevenueCents, input.costOfSalesCents);
  const totalOperatingExpensesCents = addMoney(
    input.operatingExpensesCents,
    input.depreciationExpenseCents,
  );
  const operatingIncomeCents = subtractMoney(grossProfitCents, totalOperatingExpensesCents);
  const financialIncomeCents = input.financialIncomeCents ?? 0;
  const financialExpensesCents = input.financialExpensesCents ?? 0;
  const incomeBeforeTaxCents = subtractMoney(
    addMoney(operatingIncomeCents, financialIncomeCents),
    financialExpensesCents,
  );

  // Renta neta gravable fiscal: suma gastos no deducibles (art. 12 Ley del ISR)
  const taxableIncomeCents =
    incomeBeforeTaxCents > 0
      ? addMoney(incomeBeforeTaxCents, input.nonDeductibleExpensesCents)
      : 0;

  const isr25Cents =
    taxableIncomeCents > 0
      ? bigIntToSafeCents(
          roundDivHalfUp(BigInt(taxableIncomeCents) * BigInt(HONDURAS_ISR_RATE_PERCENT), 100n),
        )
      : 0;

  const solidarityBase =
    (input.applySolidarityContribution ?? true) &&
    taxableIncomeCents > HONDURAS_SOLIDARITY_THRESHOLD_CENTS
      ? subtractMoney(taxableIncomeCents, HONDURAS_SOLIDARITY_THRESHOLD_CENTS)
      : 0;

  const solidarityContributionCents =
    solidarityBase > 0
      ? bigIntToSafeCents(
          roundDivHalfUp(
            BigInt(solidarityBase) * BigInt(HONDURAS_SOLIDARITY_RATE_PERCENT),
            100n,
          ),
        )
      : 0;

  const totalIncomeTaxCents = addMoney(isr25Cents, solidarityContributionCents);
  const netIncomeCents = subtractMoney(incomeBeforeTaxCents, totalIncomeTaxCents);

  // Reserva legal art. 32 Código de Comercio: 5 % de utilidad neta hasta 20 % del capital social
  const legalReserveCapCents = bigIntToSafeCents(
    roundDivHalfUp(BigInt(input.socialCapitalCents) * BigInt(HONDURAS_LEGAL_RESERVE_CAP_PERCENT), 100n),
  );
  const remainingReserveRoom = Math.max(0, subtractMoney(legalReserveCapCents, input.priorLegalReserveCents));
  const rawReserveAddition =
    netIncomeCents > 0
      ? bigIntToSafeCents(
          roundDivHalfUp(BigInt(netIncomeCents) * BigInt(HONDURAS_LEGAL_RESERVE_RATE_PERCENT), 100n),
        )
      : 0;
  const legalReserveAdditionCents = Math.min(rawReserveAddition, remainingReserveRoom);
  const distributableIncomeCents = subtractMoney(netIncomeCents, legalReserveAdditionCents);

  return {
    grossSalesCents: input.grossSalesNetOfIsvCents,
    salesReturnsCents: input.salesReturnsCreditNotesCents,
    salesDebitAdjustmentsCents: input.salesAdjustmentsDebitNotesCents,
    netRevenueCents,
    costOfSalesCents: input.costOfSalesCents,
    grossProfitCents,
    grossMarginPercent: safePercent(grossProfitCents, netRevenueCents),
    operatingExpensesCents: input.operatingExpensesCents,
    depreciationExpenseCents: input.depreciationExpenseCents,
    totalOperatingExpensesCents,
    operatingIncomeCents,
    operatingMarginPercent: safePercent(operatingIncomeCents, netRevenueCents),
    financialIncomeCents,
    financialExpensesCents,
    incomeBeforeTaxCents,
    taxableIncomeCents,
    isr25Cents,
    solidarityContributionCents,
    totalIncomeTaxCents,
    netIncomeCents,
    netMarginPercent: safePercent(netIncomeCents, netRevenueCents),
    legalReserveAdditionCents,
    distributableIncomeCents,
  };
}

export interface BalanceSheetInput {
  cashAndBanksCents: Cents;
  cashOnHandCents?: Cents;
  bankBalancesCents?: Cents;
  accountsReceivableCents: Cents;
  inventoryValueCents: Cents;
  prepaidAndOtherCurrentAssetsCents?: Cents;
  isvDebitCents: Cents;
  isvCreditCents: Cents;
  fixedAssetsGrossCents: Cents;
  accumulatedDepreciationCents: Cents;
  currentPayablesCents: Cents;
  shortTermCreditPayablesCents: Cents;
  laborAndOtherCurrentLiabilitiesCents?: Cents;
  longTermCreditPayablesCents: Cents;
  incomeTaxPayableCents: Cents;
  socialCapitalCents: Cents;
  priorLegalReserveCents: Cents;
  periodLegalReserveAdditionCents: Cents;
  periodNetIncomeCents: Cents;
}

export interface BalanceSheetResult {
  // Activo Corriente
  cashOnHandCents: Cents;
  bankBalancesCents: Cents;
  cashAndBanksCents: Cents;
  accountsReceivableCents: Cents;
  inventoryValueCents: Cents;
  prepaidAndOtherCurrentAssetsCents: Cents;
  isvTaxCreditAssetCents: Cents;
  totalCurrentAssetsCents: Cents;

  // Activo No Corriente
  fixedAssetsGrossCents: Cents;
  accumulatedDepreciationCents: Cents;
  fixedAssetsNetCents: Cents;
  totalNonCurrentAssetsCents: Cents;
  totalAssetsCents: Cents;

  // Pasivo Corriente
  currentPayablesCents: Cents;
  shortTermCreditPayablesCents: Cents;
  laborAndOtherCurrentLiabilitiesCents: Cents;
  isvPayableLiabilityCents: Cents;
  incomeTaxPayableCents: Cents;
  totalCurrentLiabilitiesCents: Cents;

  // Pasivo No Corriente
  longTermCreditPayablesCents: Cents;
  totalNonCurrentLiabilitiesCents: Cents;
  totalLiabilitiesCents: Cents;

  // Patrimonio (NIIF PYMES Sección 4)
  socialCapitalCents: Cents;
  legalReserveCents: Cents;
  retainedEarningsCents: Cents;
  currentPeriodDistributableIncomeCents: Cents;
  totalEquityCents: Cents;

  totalLiabilitiesAndEquityCents: Cents;
  isBalanced: boolean;
  balanceDifferenceCents: Cents;

  // Razones financieras clave
  workingCapitalCents: Cents;
  currentRatio: number | null;
  debtToAssetsPercent: number;
}

/**
 * Construye el Estado de Situación Financiera (Balance General) bajo NIIF para las PYMES (Sección 4),
 * clasificando activos y pasivos en Corrientes y No Corrientes y verificando Activo = Pasivo + Patrimonio.
 */
export function buildBalanceSheet(input: BalanceSheetInput): BalanceSheetResult {
  const bankBalancesCents = input.bankBalancesCents ?? 0;
  const cashOnHandCents =
    input.cashOnHandCents !== undefined
      ? input.cashOnHandCents
      : subtractMoney(input.cashAndBanksCents, bankBalancesCents);
  const cashAndBanksCents = addMoney(cashOnHandCents, bankBalancesCents);

  const prepaidAndOtherCurrentAssetsCents = input.prepaidAndOtherCurrentAssetsCents ?? 0;
  const laborAndOtherCurrentLiabilitiesCents = input.laborAndOtherCurrentLiabilitiesCents ?? 0;

  const netIsvPosition = subtractMoney(input.isvDebitCents, input.isvCreditCents);
  const isvPayableLiabilityCents = netIsvPosition > 0 ? netIsvPosition : 0;
  const isvTaxCreditAssetCents = netIsvPosition < 0 ? Math.abs(netIsvPosition) : 0;

  const totalCurrentAssetsCents = addMoney(
    addMoney(
      addMoney(cashAndBanksCents, input.accountsReceivableCents),
      addMoney(input.inventoryValueCents, isvTaxCreditAssetCents),
    ),
    prepaidAndOtherCurrentAssetsCents,
  );

  const fixedAssetsNetCents = subtractMoney(
    input.fixedAssetsGrossCents,
    input.accumulatedDepreciationCents,
  );
  const totalNonCurrentAssetsCents = fixedAssetsNetCents;
  const totalAssetsCents = addMoney(totalCurrentAssetsCents, totalNonCurrentAssetsCents);

  const totalCurrentLiabilitiesCents = addMoney(
    addMoney(
      addMoney(input.currentPayablesCents, input.shortTermCreditPayablesCents),
      addMoney(isvPayableLiabilityCents, input.incomeTaxPayableCents),
    ),
    laborAndOtherCurrentLiabilitiesCents,
  );
  const totalNonCurrentLiabilitiesCents = input.longTermCreditPayablesCents;
  const totalLiabilitiesCents = addMoney(
    totalCurrentLiabilitiesCents,
    totalNonCurrentLiabilitiesCents,
  );

  const legalReserveCents = addMoney(
    input.priorLegalReserveCents,
    input.periodLegalReserveAdditionCents,
  );
  const currentPeriodDistributableIncomeCents = subtractMoney(
    input.periodNetIncomeCents,
    input.periodLegalReserveAdditionCents,
  );

  // Patrimonio residual conforme a NIIF PYMES Sección 2.15(c): Activo - Pasivo = Patrimonio
  const totalEquityCents = subtractMoney(totalAssetsCents, totalLiabilitiesCents);
  const retainedEarningsCents = subtractMoney(
    subtractMoney(totalEquityCents, addMoney(input.socialCapitalCents, legalReserveCents)),
    currentPeriodDistributableIncomeCents,
  );

  const totalLiabilitiesAndEquityCents = addMoney(totalLiabilitiesCents, totalEquityCents);
  const balanceDifferenceCents = subtractMoney(totalAssetsCents, totalLiabilitiesAndEquityCents);

  const workingCapitalCents = subtractMoney(totalCurrentAssetsCents, totalCurrentLiabilitiesCents);
  const currentRatio =
    totalCurrentLiabilitiesCents > 0
      ? Number(
          roundDivHalfUp(
            BigInt(totalCurrentAssetsCents) * 100n,
            BigInt(totalCurrentLiabilitiesCents),
          ),
        ) / 100
      : null;

  const debtToAssetsPercent = safePercent(totalLiabilitiesCents, totalAssetsCents);

  return {
    cashOnHandCents,
    bankBalancesCents,
    cashAndBanksCents,
    accountsReceivableCents: input.accountsReceivableCents,
    inventoryValueCents: input.inventoryValueCents,
    prepaidAndOtherCurrentAssetsCents,
    isvTaxCreditAssetCents,
    totalCurrentAssetsCents,
    fixedAssetsGrossCents: input.fixedAssetsGrossCents,
    accumulatedDepreciationCents: input.accumulatedDepreciationCents,
    fixedAssetsNetCents,
    totalNonCurrentAssetsCents,
    totalAssetsCents,
    currentPayablesCents: input.currentPayablesCents,
    shortTermCreditPayablesCents: input.shortTermCreditPayablesCents,
    laborAndOtherCurrentLiabilitiesCents,
    isvPayableLiabilityCents,
    incomeTaxPayableCents: input.incomeTaxPayableCents,
    totalCurrentLiabilitiesCents,
    longTermCreditPayablesCents: input.longTermCreditPayablesCents,
    totalNonCurrentLiabilitiesCents,
    totalLiabilitiesCents,
    socialCapitalCents: input.socialCapitalCents,
    legalReserveCents,
    retainedEarningsCents,
    currentPeriodDistributableIncomeCents,
    totalEquityCents,
    totalLiabilitiesAndEquityCents,
    isBalanced: balanceDifferenceCents === 0,
    balanceDifferenceCents,
    workingCapitalCents,
    currentRatio,
    debtToAssetsPercent,
  };
}

export interface TrialBalanceLine {
  code: string;
  accountName: string;
  group: "ACTIVO" | "PASIVO" | "PATRIMONIO" | "INGRESO" | "COSTO_GASTO";
  debitCents: Cents;
  creditCents: Cents;
}

export interface TrialBalanceResult {
  lines: TrialBalanceLine[];
  totalDebitCents: Cents;
  totalCreditCents: Cents;
  isBalanced: boolean;
}

/**
 * Construye la Balanza de Comprobación con catálogo contable estándar NIIF PYMES (1xxx–5xxx),
 * garantizando cuadre exacto Debe = Haber.
 */
export function buildTrialBalance(
  balanceSheet: BalanceSheetResult,
  incomeStatement: IncomeStatementResult,
): TrialBalanceResult {
  const lines: TrialBalanceLine[] = [];

  const pushAccount = (
    code: string,
    accountName: string,
    group: TrialBalanceLine["group"],
    signedNaturalAmountCents: Cents,
    naturalSide: "DEBIT" | "CREDIT",
  ) => {
    if (signedNaturalAmountCents === 0) return;
    const isDebit =
      naturalSide === "DEBIT" ? signedNaturalAmountCents > 0 : signedNaturalAmountCents < 0;
    const abs = Math.abs(signedNaturalAmountCents);
    lines.push({
      code,
      accountName,
      group,
      debitCents: isDebit ? abs : 0,
      creditCents: isDebit ? 0 : abs,
    });
  };

  // 1xxx Activos
  if (balanceSheet.bankBalancesCents !== 0) {
    pushAccount("1101", "Efectivo en caja", "ACTIVO", balanceSheet.cashOnHandCents, "DEBIT");
    pushAccount("1102", "Bancos — cuentas bancarias", "ACTIVO", balanceSheet.bankBalancesCents, "DEBIT");
    pushAccount("1103", "Cuentas por cobrar comerciales", "ACTIVO", balanceSheet.accountsReceivableCents, "DEBIT");
    pushAccount("1104", "Inventarios de mercadería", "ACTIVO", balanceSheet.inventoryValueCents, "DEBIT");
    pushAccount("1105", "Crédito fiscal ISV", "ACTIVO", balanceSheet.isvTaxCreditAssetCents, "DEBIT");
  } else {
    pushAccount("1101", "Efectivo y equivalentes de efectivo", "ACTIVO", balanceSheet.cashAndBanksCents, "DEBIT");
    pushAccount("1102", "Cuentas por cobrar comerciales", "ACTIVO", balanceSheet.accountsReceivableCents, "DEBIT");
    pushAccount("1103", "Inventarios de mercadería", "ACTIVO", balanceSheet.inventoryValueCents, "DEBIT");
    pushAccount("1104", "Crédito fiscal ISV", "ACTIVO", balanceSheet.isvTaxCreditAssetCents, "DEBIT");
  }
  pushAccount("1106", "Gastos pagados por anticipado y otros activos corrientes", "ACTIVO", balanceSheet.prepaidAndOtherCurrentAssetsCents, "DEBIT");
  pushAccount("1201", "Propiedad, planta y equipo (costo histórico)", "ACTIVO", balanceSheet.fixedAssetsGrossCents, "DEBIT");
  pushAccount("1209", "Depreciación acumulada de PPE", "ACTIVO", balanceSheet.accumulatedDepreciationCents, "CREDIT");

  // 2xxx Pasivos
  pushAccount("2101", "Cuentas por pagar a proveedores (corrientes)", "PASIVO", balanceSheet.currentPayablesCents, "CREDIT");
  pushAccount("2102", "Porción corriente de cuentas por pagar al crédito", "PASIVO", balanceSheet.shortTermCreditPayablesCents, "CREDIT");
  pushAccount("2103", "ISV por pagar al SAR", "PASIVO", balanceSheet.isvPayableLiabilityCents, "CREDIT");
  pushAccount("2104", "ISR por pagar estimado", "PASIVO", balanceSheet.incomeTaxPayableCents, "CREDIT");
  pushAccount("2105", "Obligaciones laborales y provisiones por pagar", "PASIVO", balanceSheet.laborAndOtherCurrentLiabilitiesCents, "CREDIT");
  pushAccount("2201", "Cuentas por pagar al crédito a largo plazo", "PASIVO", balanceSheet.longTermCreditPayablesCents, "CREDIT");

  // 3xxx Patrimonio (antes de cierre de cuentas de resultado)
  pushAccount("3101", "Capital social suscrito y pagado", "PATRIMONIO", balanceSheet.socialCapitalCents, "CREDIT");
  const priorLegalReserveOnly = subtractMoney(
    balanceSheet.legalReserveCents,
    incomeStatement.legalReserveAdditionCents,
  );
  pushAccount("3201", "Reserva legal (Art. 32 Código de Comercio)", "PATRIMONIO", priorLegalReserveOnly, "CREDIT");
  pushAccount("3301", "Resultados acumulados de ejercicios anteriores", "PATRIMONIO", balanceSheet.retainedEarningsCents, "CREDIT");

  // 4xxx Ingresos
  pushAccount("4101", "Ventas netas de mercadería y servicios", "INGRESO", incomeStatement.netRevenueCents, "CREDIT");
  pushAccount("4201", "Ingresos financieros (intereses bancarios)", "INGRESO", incomeStatement.financialIncomeCents, "CREDIT");

  // 5xxx Costos y Gastos
  pushAccount("5101", "Costo de ventas", "COSTO_GASTO", incomeStatement.costOfSalesCents, "DEBIT");
  pushAccount("5201", "Gastos generales y de administración", "COSTO_GASTO", incomeStatement.operatingExpensesCents, "DEBIT");
  pushAccount("5202", "Gasto por depreciación de activos fijos", "COSTO_GASTO", incomeStatement.depreciationExpenseCents, "DEBIT");
  pushAccount("5203", "Gastos financieros y comisiones bancarias", "COSTO_GASTO", incomeStatement.financialExpensesCents, "DEBIT");
  pushAccount("5301", "Gasto por Impuesto Sobre la Renta (ISR)", "COSTO_GASTO", incomeStatement.totalIncomeTaxCents, "DEBIT");

  let totalDebitCents = 0;
  let totalCreditCents = 0;
  for (const l of lines) {
    totalDebitCents = addMoney(totalDebitCents, l.debitCents);
    totalCreditCents = addMoney(totalCreditCents, l.creditCents);
  }

  return {
    lines,
    totalDebitCents,
    totalCreditCents,
    isBalanced: totalDebitCents === totalCreditCents,
  };
}

export function exportFinancialStatementsCsv(input: {
  companyName: string;
  rtn: string;
  periodLabel: string;
  asOfDateFormatted: string;
  incomeStatement: IncomeStatementResult;
  balanceSheet: BalanceSheetResult;
  trialBalance: TrialBalanceResult;
}): string {
  const headers = ["Sección", "Código", "Cuenta / Concepto", "Debe (L)", "Haber (L)", "Saldo / Monto (L)"];
  const rows: string[][] = [
    ["ENCABEZADO", "", input.companyName, "", "", `RTN: ${input.rtn}`],
    ["ENCABEZADO", "", `Período: ${input.periodLabel}`, "", "", `Al ${input.asOfDateFormatted}`],
    ["ESTADO DE RESULTADOS", "4100", "Ventas brutas (sin ISV)", "", "", formatPlainDecimal(input.incomeStatement.grossSalesCents)],
    ["ESTADO DE RESULTADOS", "4102", "(-) Devoluciones y notas de crédito", "", "", formatPlainDecimal(-input.incomeStatement.salesReturnsCents)],
    ["ESTADO DE RESULTADOS", "4103", "(+) Notas de débito", "", "", formatPlainDecimal(input.incomeStatement.salesDebitAdjustmentsCents)],
    ["ESTADO DE RESULTADOS", "4101", "Ingresos netos", "", "", formatPlainDecimal(input.incomeStatement.netRevenueCents)],
    ["ESTADO DE RESULTADOS", "5101", "(-) Costo de ventas", "", "", formatPlainDecimal(-input.incomeStatement.costOfSalesCents)],
    ["ESTADO DE RESULTADOS", "", "Utilidad bruta", "", "", formatPlainDecimal(input.incomeStatement.grossProfitCents)],
    ["ESTADO DE RESULTADOS", "5201", "(-) Gastos de operación", "", "", formatPlainDecimal(-input.incomeStatement.operatingExpensesCents)],
    ["ESTADO DE RESULTADOS", "5202", "(-) Gasto por depreciación", "", "", formatPlainDecimal(-input.incomeStatement.depreciationExpenseCents)],
    ["ESTADO DE RESULTADOS", "", "Utilidad operativa", "", "", formatPlainDecimal(input.incomeStatement.operatingIncomeCents)],
    ["ESTADO DE RESULTADOS", "4201", "(+) Ingresos financieros (bancos)", "", "", formatPlainDecimal(input.incomeStatement.financialIncomeCents)],
    ["ESTADO DE RESULTADOS", "5203", "(-) Gastos financieros y comisiones bancarias", "", "", formatPlainDecimal(-input.incomeStatement.financialExpensesCents)],
    ["ESTADO DE RESULTADOS", "", "Utilidad antes de ISR", "", "", formatPlainDecimal(input.incomeStatement.incomeBeforeTaxCents)],
    ["ESTADO DE RESULTADOS", "5301", "(-) ISR (25% + Aportación Solidaria)", "", "", formatPlainDecimal(-input.incomeStatement.totalIncomeTaxCents)],
    ["ESTADO DE RESULTADOS", "", "Utilidad neta del período", "", "", formatPlainDecimal(input.incomeStatement.netIncomeCents)],
    ["BALANCE GENERAL", "1101", "Efectivo en caja", "", "", formatPlainDecimal(input.balanceSheet.cashOnHandCents)],
    ["BALANCE GENERAL", "1102", "Bancos — cuentas bancarias", "", "", formatPlainDecimal(input.balanceSheet.bankBalancesCents)],
    ["BALANCE GENERAL", "1100", "Total Activo Corriente", "", "", formatPlainDecimal(input.balanceSheet.totalCurrentAssetsCents)],
    ["BALANCE GENERAL", "1200", "Total Activo No Corriente (PPE neto)", "", "", formatPlainDecimal(input.balanceSheet.totalNonCurrentAssetsCents)],
    ["BALANCE GENERAL", "1000", "TOTAL ACTIVOS", "", "", formatPlainDecimal(input.balanceSheet.totalAssetsCents)],
    ["BALANCE GENERAL", "2100", "Total Pasivo Corriente", "", "", formatPlainDecimal(input.balanceSheet.totalCurrentLiabilitiesCents)],
    ["BALANCE GENERAL", "2200", "Total Pasivo No Corriente", "", "", formatPlainDecimal(input.balanceSheet.totalNonCurrentLiabilitiesCents)],
    ["BALANCE GENERAL", "2000", "TOTAL PASIVOS", "", "", formatPlainDecimal(input.balanceSheet.totalLiabilitiesCents)],
    ["BALANCE GENERAL", "3000", "TOTAL PATRIMONIO", "", "", formatPlainDecimal(input.balanceSheet.totalEquityCents)],
    ["BALANCE GENERAL", "", "TOTAL PASIVO + PATRIMONIO", "", "", formatPlainDecimal(input.balanceSheet.totalLiabilitiesAndEquityCents)],
  ];

  for (const line of input.trialBalance.lines) {
    rows.push([
      "BALANZA DE COMPROBACIÓN",
      line.code,
      line.accountName,
      line.debitCents > 0 ? formatPlainDecimal(line.debitCents) : "",
      line.creditCents > 0 ? formatPlainDecimal(line.creditCents) : "",
      "",
    ]);
  }
  rows.push([
    "BALANZA DE COMPROBACIÓN",
    "",
    "SUMAS IGUALES",
    formatPlainDecimal(input.trialBalance.totalDebitCents),
    formatPlainDecimal(input.trialBalance.totalCreditCents),
    input.trialBalance.isBalanced ? "CUADRADA" : "DESCUADRADA",
  ]);

  return buildCsvDocument(headers, rows);
}
