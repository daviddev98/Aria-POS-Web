import { describe, expect, it } from "vitest";
import {
  buildReversalLines,
  computeJournalAccountBalances,
  exportJournalEntriesCsv,
  formatJournalEntryNumber,
  getChartAccount,
  summarizeJournalEntries,
  validateJournalEntryLines,
} from "@/domain/accounting/journal-entries";
import { UTF8_BOM } from "@/domain/sar/exports";

describe("journal-entries (Partidas Contables y Libro Diario NIIF PYMES Honduras)", () => {
  it("valida cuadre estricto Debe = Haber y rechaza partidas descuadradas o inválidas", () => {
    const valid = validateJournalEntryLines([
      { accountCode: "5204", memo: "Provisión aguinaldo", debitCents: 1_200_000, creditCents: 0 },
      { accountCode: "2105", memo: "Aguinaldo por pagar", debitCents: 0, creditCents: 1_200_000 },
    ]);

    expect(valid.isBalanced).toBe(true);
    expect(valid.totalDebitCents).toBe(1_200_000);
    expect(valid.totalCreditCents).toBe(1_200_000);
    expect(valid.differenceCents).toBe(0);
    expect(valid.lines[0]?.accountName).toContain("Sueldos");

    // Descuadrada debe fallar al contabilizar
    expect(() =>
      validateJournalEntryLines([
        { accountCode: "5205", debitCents: 500_000, creditCents: 0 },
        { accountCode: "1102", debitCents: 0, creditCents: 450_000 },
      ]),
    ).toThrow(/descuadrada/i);

    // Con requireBalanced: false (borrador) calcula la diferencia sin lanzar
    const draft = validateJournalEntryLines(
      [
        { accountCode: "5205", debitCents: 500_000, creditCents: 0 },
        { accountCode: "1102", debitCents: 0, creditCents: 450_000 },
      ],
      { requireBalanced: false },
    );
    expect(draft.isBalanced).toBe(false);
    expect(draft.differenceCents).toBe(50_000);

    // Cuenta inexistente, menos de 2 líneas o ambos lados positivos fallan
    expect(() =>
      validateJournalEntryLines([{ accountCode: "1101", debitCents: 100, creditCents: 0 }]),
    ).toThrow();
    expect(() =>
      validateJournalEntryLines([
        { accountCode: "9999", debitCents: 100, creditCents: 0 },
        { accountCode: "1101", debitCents: 0, creditCents: 100 },
      ]),
    ).toThrow();
    expect(() =>
      validateJournalEntryLines([
        { accountCode: "1101", debitCents: 100, creditCents: 50 },
        { accountCode: "1102", debitCents: 0, creditCents: 50 },
      ]),
    ).toThrow();
    expect(() =>
      validateJournalEntryLines([
        { accountCode: "1101", debitCents: 0, creditCents: 0 },
        { accountCode: "1102", debitCents: 0, creditCents: 0 },
      ]),
    ).toThrow();
  });

  it("genera contra-partida de reversión exacta que netea a cero en mayorización", () => {
    const original = [
      { accountCode: "1106", memo: "Seguro anual", debitCents: 2_400_000, creditCents: 0 },
      { accountCode: "1102", memo: "Cheque seguro", debitCents: 0, creditCents: 2_400_000 },
    ];
    const reversed = buildReversalLines(original);
    const revEval = validateJournalEntryLines(reversed);
    expect(revEval.isBalanced).toBe(true);
    expect(revEval.lines[0]?.creditCents).toBe(2_400_000);
    expect(revEval.lines[1]?.debitCents).toBe(2_400_000);

    const balances = computeJournalAccountBalances([
      {
        entryNumber: formatJournalEntryNumber(2026, 1),
        entryDate: "2026-12-05",
        entryType: "DIARIO",
        status: "CONTABILIZADA",
        description: "Seguro anual",
        lines: validateJournalEntryLines(original).lines,
      },
      {
        entryNumber: formatJournalEntryNumber(2026, 2),
        entryDate: "2026-12-06",
        entryType: "AJUSTE",
        status: "CONTABILIZADA",
        description: "Reversión seguro",
        lines: revEval.lines,
      },
    ]);

    const acc1106 = balances.find((b) => b.code === "1106");
    expect(acc1106?.naturalBalanceCents).toBe(0);
    expect(acc1106?.movementCount).toBe(2);
  });

  it("mayoriza solo partidas CONTABILIZADAS, resume totales y exporta CSV UTF-8", () => {
    expect(getChartAccount("2105")?.normalSide).toBe("CREDIT");
    expect(getChartAccount("NOPE")).toBeNull();
    expect(formatJournalEntryNumber(2026, 7)).toBe("P-2026-0007");

    const entries = [
      {
        entryNumber: "P-2026-0001",
        entryDate: "2026-12-10",
        entryType: "AJUSTE" as const,
        status: "CONTABILIZADA" as const,
        description: "Provisión aguinaldo y 14.º mes",
        reference: "AJ-12-01",
        totalDebitCents: 1_500_000,
        totalCreditCents: 1_500_000,
        lines: validateJournalEntryLines([
          { accountCode: "5204", debitCents: 1_500_000, creditCents: 0 },
          { accountCode: "2105", debitCents: 0, creditCents: 1_500_000 },
        ]).lines,
      },
      {
        entryNumber: "P-2026-0002",
        entryDate: "2026-12-15",
        entryType: "DIARIO" as const,
        status: "BORRADOR" as const,
        description: "Borrador pendiente",
        totalDebitCents: 300_000,
        totalCreditCents: 300_000,
        lines: validateJournalEntryLines([
          { accountCode: "5205", debitCents: 300_000, creditCents: 0 },
          { accountCode: "1102", debitCents: 0, creditCents: 300_000 },
        ]).lines,
      },
      {
        entryNumber: "P-2026-0003",
        entryDate: "2026-12-16",
        entryType: "DIARIO" as const,
        status: "ANULADA" as const,
        description: "Partida anulada",
        totalDebitCents: 100_000,
        totalCreditCents: 100_000,
        lines: validateJournalEntryLines([
          { accountCode: "5201", debitCents: 100_000, creditCents: 0 },
          { accountCode: "1101", debitCents: 0, creditCents: 100_000 },
        ]).lines,
      },
    ];

    const ledger = computeJournalAccountBalances(entries, {
      fromDateIso: "2026-12-01",
      toDateIso: "2026-12-31",
    });
    expect(ledger.find((a) => a.code === "5204")?.naturalBalanceCents).toBe(1_500_000);
    expect(ledger.find((a) => a.code === "2105")?.naturalBalanceCents).toBe(1_500_000);
    expect(ledger.find((a) => a.code === "5205")?.naturalBalanceCents).toBe(0); // borrador ignorado

    const summary = summarizeJournalEntries(entries);
    expect(summary.postedCount).toBe(1);
    expect(summary.draftCount).toBe(1);
    expect(summary.voidedCount).toBe(1);
    expect(summary.allPostedBalanced).toBe(true);
    expect(summary.totalPostedDebitCents).toBe(1_500_000);

    const csv = exportJournalEntriesCsv(entries);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain("P-2026-0001");
    expect(csv).toContain("5204");
    expect(csv).toContain("2105");
  });
});
