import { describe, expect, it } from "vitest";
import {
  BankTransactionInput,
  calculateBankReconciliation,
  computeBankLedger,
  exportBankLedgerCsv,
  getBankCategoryPolicy,
  summarizeBankAccounts,
  validateBankCategoryDirection,
} from "@/domain/accounting/banking";
import { UTF8_BOM } from "@/domain/sar/exports";

const SAMPLE_TXS: BankTransactionInput[] = [
  {
    id: "tx-1",
    transactionDate: "2026-12-02",
    direction: "INGRESO",
    category: "DEPOSITO_CAJA",
    paymentInstrument: "DEPOSITO",
    reference: "DEP-001",
    counterparty: "Caja 001",
    description: "Depósito de ventas en efectivo",
    amountCents: 10_000_000, // L 100,000.00
    counterpartAccountCode: "1101",
    isReconciled: true,
    reconciledDate: "2026-12-05",
    status: "ACTIVA",
    createdAtIso: "2026-12-02T10:00:00Z",
  },
  {
    id: "tx-2",
    transactionDate: "2026-12-10",
    direction: "EGRESO",
    category: "PAGO_PROVEEDOR",
    paymentInstrument: "CHEQUE",
    reference: "CHQ-1042",
    counterparty: "Proveedor S.A.",
    description: "Pago factura proveedor",
    amountCents: 3_500_000, // L 35,000.00
    counterpartAccountCode: "2101",
    isReconciled: true,
    reconciledDate: "2026-12-12",
    status: "ACTIVA",
    createdAtIso: "2026-12-10T11:00:00Z",
  },
  {
    id: "tx-3",
    transactionDate: "2026-12-20",
    direction: "EGRESO",
    category: "COMISION_BANCARIA",
    paymentInstrument: "NOTA_DEBITO_BANCARIA",
    reference: "ND-881",
    counterparty: "BAC Credomatic",
    description: "Comisión mensual de manejo de cuenta",
    amountCents: 50_000, // L 500.00
    counterpartAccountCode: "5203",
    isReconciled: true,
    reconciledDate: "2026-12-20",
    status: "ACTIVA",
    createdAtIso: "2026-12-20T09:00:00Z",
  },
  {
    id: "tx-4",
    transactionDate: "2026-12-28",
    direction: "INGRESO",
    category: "COBRO_CLIENTE",
    paymentInstrument: "TRANSFERENCIA",
    reference: "ACH-9921",
    counterparty: "Cliente Norte",
    description: "Transferencia en tránsito",
    amountCents: 2_000_000, // L 20,000.00 (no conciliada)
    counterpartAccountCode: "1103",
    isReconciled: false,
    status: "ACTIVA",
    createdAtIso: "2026-12-28T15:00:00Z",
  },
  {
    id: "tx-5",
    transactionDate: "2026-12-29",
    direction: "EGRESO",
    category: "PAGO_PROVEEDOR",
    paymentInstrument: "CHEQUE",
    reference: "CHQ-1043",
    counterparty: "Distribuidora Atlántida",
    description: "Cheque en circulación pendiente de cobro",
    amountCents: 1_200_000, // L 12,000.00 (no conciliado)
    counterpartAccountCode: "2101",
    isReconciled: false,
    status: "ACTIVA",
    createdAtIso: "2026-12-29T16:00:00Z",
  },
  {
    id: "tx-void",
    transactionDate: "2026-12-15",
    direction: "EGRESO",
    category: "GASTO_OPERATIVO",
    paymentInstrument: "CHEQUE",
    reference: "CHQ-1041",
    counterparty: "Cheque anulado",
    description: "Cheque dañado en impresión",
    amountCents: 999_999,
    counterpartAccountCode: "5201",
    isReconciled: false,
    status: "ANULADA",
    createdAtIso: "2026-12-15T12:00:00Z",
  },
];

describe("banking (Libro Auxiliar de Bancos y Conciliación Bancaria contable)", () => {
  it("calcula saldo corrido en libros, partidas en tránsito y excluye anulados del saldo", () => {
    // Apertura L 200,000 + Ingresos (100k + 20k) - Egresos (35k + 0.5k + 12k) = L 272,500.00
    const ledger = computeBankLedger(20_000_000, SAMPLE_TXS, {
      asOfDateIso: "2026-12-31",
      bankAccountCode: "1102-01",
    });

    expect(ledger.bookBalanceCents).toBe(27_250_000);
    // Saldo conciliado = 200k + 100k - 35k - 0.5k = 264.5k
    expect(ledger.reconciledBalanceCents).toBe(26_450_000);
    expect(ledger.depositsInTransitCents).toBe(2_000_000);
    expect(ledger.checksInTransitCents).toBe(1_200_000);
    expect(ledger.activeCount).toBe(5);
    expect(ledger.reconciledCount).toBe(3);
    expect(ledger.unreconciledCount).toBe(2);
    expect(ledger.voidedCount).toBe(1);

    const firstRow = ledger.rows[0];
    expect(firstRow?.accountingEntrySummary).toBe("Debe 1102-01 / Haber 1101");
    expect(firstRow?.runningBalanceCents).toBe(30_000_000);
  });

  it("concilia exactamente cuando saldo banco + depósitos tránsito - cheques tránsito = saldo libros", () => {
    // Saldo estado cuenta banco = saldo conciliado = 26,450,000
    // Ajustado banco = 26,450,000 + 2,000,000 - 1,200,000 = 27,250,000 === saldo libros!
    const ok = calculateBankReconciliation({
      openingBalanceCents: 20_000_000,
      transactions: SAMPLE_TXS,
      statementBalanceCents: 26_450_000,
      cutoffDateIso: "2026-12-31",
      bankAccountCode: "1102-01",
    });

    expect(ok.isBalanced).toBe(true);
    expect(ok.status).toBe("CONCILIADA");
    expect(ok.differenceCents).toBe(0);
    expect(ok.adjustedBankBalanceCents).toBe(27_250_000);

    // Con diferencia bancaria no registrada (ej. comisión no contabilizada de L 250.00)
    const diff = calculateBankReconciliation({
      openingBalanceCents: 20_000_000,
      transactions: SAMPLE_TXS,
      statementBalanceCents: 26_425_000,
      cutoffDateIso: "2026-12-31",
    });

    expect(diff.isBalanced).toBe(false);
    expect(diff.status).toBe("CON_DIFERENCIA");
    expect(diff.differenceCents).toBe(25_000);
  });

  it("valida coherencia entre categoría contable y dirección, consolida resumen y exporta CSV", () => {
    expect(getBankCategoryPolicy("INTERES_BANCARIO").counterpartAccountCode).toBe("4201");
    expect(getBankCategoryPolicy("COMISION_BANCARIA").counterpartAccountCode).toBe("5203");
    expect(() => validateBankCategoryDirection("COMISION_BANCARIA", "INGRESO")).toThrow();
    expect(validateBankCategoryDirection("DEPOSITO_CAJA", "INGRESO").counterpartAccountCode).toBe(
      "1101",
    );

    const ledger1 = computeBankLedger(20_000_000, SAMPLE_TXS, { bankAccountCode: "1102-01" });
    const ledger2 = computeBankLedger(5_000_000, [], { bankAccountCode: "1102-02" });

    const summary = summarizeBankAccounts([
      { isActive: true, ledger: ledger1 },
      { isActive: false, ledger: ledger2 },
    ]);
    expect(summary.activeAccountsCount).toBe(1);
    expect(summary.totalBookBalanceCents).toBe(27_250_000);
    expect(summary.totalUnreconciledCount).toBe(2);

    const csv = exportBankLedgerCsv([
      {
        accountCode: "1102-01",
        bankName: "BAC Credomatic",
        accountNumber: "7412-0088-91",
        accountType: "CHEQUES",
        openingDate: "2026-12-01",
        ledger: ledger1,
      },
    ]);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain("1102-01");
    expect(csv).toContain("BAC Credomatic");
    expect(csv).toContain("EN TRÁNSITO");
    expect(csv).toContain("ANULADA");
  });
});
