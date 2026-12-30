import { describe, expect, it } from "vitest";
import {
  buildAccountingBooks,
  exportGeneralJournalCsv,
  exportGeneralLedgerCsv,
  RawBookEntry,
} from "@/domain/accounting/accounting-books";
import { UTF8_BOM } from "@/domain/sar/exports";

const SAMPLE_ENTRIES: RawBookEntry[] = [
  // Asiento previo al período (noviembre): debe quedar como saldo anterior en Mayor (1102 y 4101 ignorada por ser resultado)
  {
    id: "e-prev",
    entryDate: "2026-11-20",
    sortKey: "2026-11-20-01",
    reference: "000-001-01-00000001",
    source: "VENTA",
    description: "Factura contado mes anterior",
    lines: [
      { accountCode: "1102", debitCents: 1_150_000, creditCents: 0 },
      { accountCode: "4101", debitCents: 0, creditCents: 1_000_000 },
      { accountCode: "2103", debitCents: 0, creditCents: 150_000 },
    ],
  },
  // Asiento 1 del período (diciembre): venta contado
  {
    id: "e-1",
    entryDate: "2026-12-05",
    sortKey: "2026-12-05-01",
    reference: "000-001-01-00000010",
    source: "VENTA",
    description: "Factura venta contado",
    lines: [
      { accountCode: "1101", debitCents: 575_000, creditCents: 0 },
      { accountCode: "4101", debitCents: 0, creditCents: 500_000 },
      { accountCode: "2103", debitCents: 0, creditCents: 75_000 },
    ],
  },
  // Asiento 2 del período: partida manual de provisión laboral
  {
    id: "e-2",
    entryDate: "2026-12-18",
    sortKey: "2026-12-18-01",
    reference: "P-2026-0001",
    source: "MANUAL",
    description: "Provisión mensual aguinaldo y 14.º mes",
    lines: [
      { accountCode: "5204", memo: "Provisión laboral", debitCents: 300_000, creditCents: 0 },
      { accountCode: "2105", memo: "Pasivo acumulado", debitCents: 0, creditCents: 300_000 },
    ],
  },
  // Asiento 3 del período: movimiento bancario subcuenta 1102-01 (se agrupa en 1102)
  {
    id: "e-3",
    entryDate: "2026-12-22",
    sortKey: "2026-12-22-01",
    reference: "ND-BAC-100",
    source: "BANCO",
    description: "Comisión bancaria BAC",
    lines: [
      { accountCode: "5203", debitCents: 25_000, creditCents: 0 },
      { accountCode: "1102-01", debitCents: 0, creditCents: 25_000 },
    ],
  },
];

describe("accounting-books (Libro Diario General y Libro Mayor General Honduras)", () => {
  it("genera Libro Diario correlativo cuadrado y Libro Mayor con saldos anteriores y saldos corridos", () => {
    const books = buildAccountingBooks({
      entries: SAMPLE_ENTRIES,
      periodStartIso: "2026-12-01",
      periodEndIso: "2026-12-31",
      initialOpeningBalances: {
        "1101": 1_000_000,
        "1102": 5_000_000,
      },
    });

    // Libro Diario: 3 asientos en diciembre (e-prev es noviembre)
    expect(books.journal.entryCount).toBe(3);
    expect(books.journal.isBalanced).toBe(true);
    expect(books.journal.totalDebitCents).toBe(900_000);
    expect(books.journal.totalCreditCents).toBe(900_000);
    expect(books.journal.entries[0]?.seatCode).toBe("AS-0001");
    expect(books.journal.entries[2]?.seatCode).toBe("AS-0003");

    // Libro Mayor: cuadrado
    expect(books.ledger.isBalanced).toBe(true);
    expect(books.ledger.totalPeriodDebitCents).toBe(900_000);
    expect(books.ledger.totalPeriodCreditCents).toBe(900_000);

    // Cuenta 1102 (Bancos): inicial 5,000,000 + prev 1,150,000 = apertura 6,150,000 - 25,000 = cierre 6,125,000
    const acc1102 = books.ledger.accounts.find((a) => a.code === "1102");
    expect(acc1102?.openingBalanceCents).toBe(6_150_000);
    expect(acc1102?.closingBalanceCents).toBe(6_125_000);

    // Cuenta 2103 (ISV por pagar - ACREEDORA): prev 150,000 + dic 75,000 = 225,000
    const acc2103 = books.ledger.accounts.find((a) => a.code === "2103");
    expect(acc2103?.openingBalanceCents).toBe(150_000);
    expect(acc2103?.closingBalanceCents).toBe(225_000);

    // Cuenta 4101 (Ventas - resultado): apertura 0 (solo período), cierre 500,000
    const acc4101 = books.ledger.accounts.find((a) => a.code === "4101");
    expect(acc4101?.openingBalanceCents).toBe(0);
    expect(acc4101?.closingBalanceCents).toBe(500_000);

    // Exportaciones CSV UTF-8 BOM
    const csvJournal = exportGeneralJournalCsv({
      companyName: "Distribuidora La Ceiba, S. de R.L.",
      rtn: "08019026123456",
      periodLabel: "Diciembre 2026",
      journal: books.journal,
    });
    expect(csvJournal.startsWith(UTF8_BOM)).toBe(true);
    expect(csvJournal).toContain("LIBRO DIARIO GENERAL");
    expect(csvJournal).toContain("AS-0001");
    expect(csvJournal).toContain("CUADRADO");

    const csvLedger = exportGeneralLedgerCsv({
      companyName: "Distribuidora La Ceiba, S. de R.L.",
      rtn: "08019026123456",
      periodLabel: "Diciembre 2026",
      ledger: books.ledger,
    });
    expect(csvLedger.startsWith(UTF8_BOM)).toBe(true);
    expect(csvLedger).toContain("LIBRO MAYOR GENERAL");
    expect(csvLedger).toContain("1102");
  });

  it("filtra correctamente por origen SOLO MANUALES u OPERACIONALES", () => {
    const manualOnly = buildAccountingBooks({
      entries: SAMPLE_ENTRIES,
      periodStartIso: "2026-12-01",
      periodEndIso: "2026-12-31",
      sourceFilter: "MANUAL",
    });
    expect(manualOnly.journal.entryCount).toBe(1);
    expect(manualOnly.journal.entries[0]?.reference).toBe("P-2026-0001");

    const opOnly = buildAccountingBooks({
      entries: SAMPLE_ENTRIES,
      periodStartIso: "2026-12-01",
      periodEndIso: "2026-12-31",
      sourceFilter: "OPERATIONAL",
    });
    expect(opOnly.journal.entryCount).toBe(2);
    expect(opOnly.journal.isBalanced).toBe(true);
  });
});
