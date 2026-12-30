import { describe, expect, it } from "vitest";
import {
  buildBalanceSheet,
  buildIncomeStatement,
  buildTrialBalance,
  exportFinancialStatementsCsv,
} from "@/domain/accounting/financial-statements";
import { UTF8_BOM } from "@/domain/sar/exports";

describe("financial-statements (NIIF PYMES Honduras, ISR 25%, Aportación Solidaria 5%, Reserva Legal 5%)", () => {
  it("calcula Estado de Resultados con ISR 25%, Aportación Solidaria (> L 1,000,000) y Reserva Legal 5%", () => {
    // Renta neta gravable: L 1,200,000.00 -> ISR 25% = L 300,000; Aport. Solidaria 5% s/ L 200,000 = L 10,000
    const stmt = buildIncomeStatement({
      grossSalesNetOfIsvCents: 250_000_000, // L 2,500,000
      salesReturnsCreditNotesCents: 10_000_000, // L 100,000
      salesAdjustmentsDebitNotesCents: 0,
      costOfSalesCents: 100_000_000, // L 1,000,000
      operatingExpensesCents: 15_000_000, // L 150,000
      depreciationExpenseCents: 5_000_000, // L 50,000
      nonDeductibleExpensesCents: 0,
      socialCapitalCents: 150_000_000, // L 1,500,000 -> tope reserva 20% = L 300,000
      priorLegalReserveCents: 10_000_000, // L 100,000
    });

    expect(stmt.netRevenueCents).toBe(240_000_000);
    expect(stmt.grossProfitCents).toBe(140_000_000);
    expect(stmt.operatingIncomeCents).toBe(120_000_000);
    expect(stmt.isr25Cents).toBe(30_000_000);
    expect(stmt.solidarityContributionCents).toBe(1_000_000);
    expect(stmt.totalIncomeTaxCents).toBe(31_000_000);
    expect(stmt.netIncomeCents).toBe(89_000_000);
    // 5% de 89,000,000 = 4,450,000
    expect(stmt.legalReserveAdditionCents).toBe(4_450_000);
    expect(stmt.distributableIncomeCents).toBe(84_550_000);
  });

  it("respeta el tope del 20% de capital social en Reserva Legal y cero ISR en pérdida", () => {
    const loss = buildIncomeStatement({
      grossSalesNetOfIsvCents: 10_000_000,
      salesReturnsCreditNotesCents: 0,
      salesAdjustmentsDebitNotesCents: 0,
      costOfSalesCents: 12_000_000,
      operatingExpensesCents: 2_000_000,
      depreciationExpenseCents: 500_000,
      nonDeductibleExpensesCents: 0,
      socialCapitalCents: 50_000_000,
      priorLegalReserveCents: 10_000_000,
    });
    expect(loss.operatingIncomeCents).toBe(-4_500_000);
    expect(loss.totalIncomeTaxCents).toBe(0);
    expect(loss.legalReserveAdditionCents).toBe(0);
    expect(loss.netIncomeCents).toBe(-4_500_000);

    // Reserva ya en el tope del 20% (10M de 50M) -> adición debe ser 0
    const capped = buildIncomeStatement({
      grossSalesNetOfIsvCents: 50_000_000,
      salesReturnsCreditNotesCents: 0,
      salesAdjustmentsDebitNotesCents: 0,
      costOfSalesCents: 20_000_000,
      operatingExpensesCents: 5_000_000,
      depreciationExpenseCents: 1_000_000,
      nonDeductibleExpensesCents: 0,
      socialCapitalCents: 50_000_000,
      priorLegalReserveCents: 10_000_000,
    });
    expect(capped.legalReserveAdditionCents).toBe(0);
  });

  it("construye Balance General cuadrado (Activo = Pasivo + Patrimonio), Balanza Debe = Haber y CSV", () => {
    const income = buildIncomeStatement({
      grossSalesNetOfIsvCents: 40_000_000,
      salesReturnsCreditNotesCents: 1_000_000,
      salesAdjustmentsDebitNotesCents: 500_000,
      costOfSalesCents: 22_000_000,
      operatingExpensesCents: 3_500_000,
      depreciationExpenseCents: 1_500_000,
      nonDeductibleExpensesCents: 0,
      socialCapitalCents: 150_000_000,
      priorLegalReserveCents: 12_000_000,
    });

    const balance = buildBalanceSheet({
      cashAndBanksCents: 65_000_000,
      accountsReceivableCents: 18_000_000,
      inventoryValueCents: 45_000_000,
      isvDebitCents: 5_850_000,
      isvCreditCents: 3_300_000,
      fixedAssetsGrossCents: 95_000_000,
      accumulatedDepreciationCents: 18_000_000,
      currentPayablesCents: 12_000_000,
      shortTermCreditPayablesCents: 8_000_000,
      longTermCreditPayablesCents: 4_000_000,
      incomeTaxPayableCents: income.totalIncomeTaxCents,
      socialCapitalCents: 150_000_000,
      priorLegalReserveCents: 12_000_000,
      periodLegalReserveAdditionCents: income.legalReserveAdditionCents,
      periodNetIncomeCents: income.netIncomeCents,
    });

    expect(balance.isBalanced).toBe(true);
    expect(balance.balanceDifferenceCents).toBe(0);
    expect(balance.totalAssetsCents).toBe(balance.totalLiabilitiesAndEquityCents);
    expect(balance.isvPayableLiabilityCents).toBe(2_550_000);
    expect(balance.isvTaxCreditAssetCents).toBe(0);
    expect(balance.currentRatio).toBeGreaterThan(1);

    const trial = buildTrialBalance(balance, income);
    expect(trial.isBalanced).toBe(true);
    expect(trial.totalDebitCents).toBe(trial.totalCreditCents);
    expect(trial.totalDebitCents).toBeGreaterThan(0);

    const csv = exportFinancialStatementsCsv({
      companyName: "Distribuidora La Ceiba, S. de R.L.",
      rtn: "08019026123456",
      periodLabel: "Diciembre 2026",
      asOfDateFormatted: "31/12/2026",
      incomeStatement: income,
      balanceSheet: balance,
      trialBalance: trial,
    });
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain("SUMAS IGUALES");
    expect(csv).toContain("CUADRADA");
  });
});
