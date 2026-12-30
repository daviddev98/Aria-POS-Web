import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildAccountingBooks, RawBookEntry } from "@/domain/accounting/accounting-books";
import { buildAccountingBooksExcelBuffer } from "@/infrastructure/exports/accounting-books-excel";

const SAMPLE_ENTRIES: RawBookEntry[] = [
  {
    id: "e-1",
    entryDate: "2026-12-05",
    sortKey: "2026-12-05-01",
    reference: "000-001-01-00000010",
    source: "VENTA",
    description: "Factura venta contado",
    lines: [
      { accountCode: "1101", memo: "Efectivo POS", debitCents: 575_000, creditCents: 0 },
      { accountCode: "4101", memo: "Base neta", debitCents: 0, creditCents: 500_000 },
      { accountCode: "2103", memo: "ISV 15%", debitCents: 0, creditCents: 75_000 },
    ],
  },
  {
    id: "e-2",
    entryDate: "2026-12-18",
    sortKey: "2026-12-18-01",
    reference: "P-2026-0001",
    source: "MANUAL",
    description: "Provisión aguinaldo y 14.º mes",
    lines: [
      { accountCode: "5204", memo: "Provisión laboral", debitCents: 300_000, creditCents: 0 },
      { accountCode: "2105", memo: "Pasivo acumulado", debitCents: 0, creditCents: 300_000 },
    ],
  },
];

describe("accounting-books-excel (Exportación Excel .xlsx con formato legal Diario y Mayor)", () => {
  it("genera archivo .xlsx válido con hojas Libro Diario General y Libro Mayor General y sumas exactas", async () => {
    const books = buildAccountingBooks({
      entries: SAMPLE_ENTRIES,
      periodStartIso: "2026-12-01",
      periodEndIso: "2026-12-31",
      initialOpeningBalances: { "1101": 1_000_000 },
    });

    const buffer = await buildAccountingBooksExcelBuffer({
      book: "ambos",
      company: {
        legalName: "Distribuidora La Ceiba, S. de R.L.",
        rtn: "08019026123456",
      },
      period: {
        periodLabel: "Diciembre 2026",
        periodStartFormatted: "01/12/2026",
        periodEndFormatted: "31/12/2026",
      },
      books,
    });

    // Verificar firma ZIP/XLSX ("PK") y leer de vuelta con ExcelJS
    expect(buffer.subarray(0, 2).toString("utf8")).toBe("PK");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);

    const diario = wb.getWorksheet("Libro Diario General");
    const mayor = wb.getWorksheet("Libro Mayor General");
    expect(diario).toBeDefined();
    expect(mayor).toBeDefined();

    // Encabezado legal en ambas hojas
    expect(diario!.getCell("A2").value).toBe("DISTRIBUIDORA LA CEIBA, S. DE R.L.");
    expect(diario!.getCell("A4").value).toBe("LIBRO DIARIO GENERAL");
    expect(mayor!.getCell("A4").value).toBe("LIBRO MAYOR GENERAL");

    // Verificar fila de Sumas Iguales del Libro Diario (Debe = Haber = L 8,750.00)
    let foundJournalTotal = false;
    diario!.eachRow((row) => {
      const text = String(row.getCell(1).value ?? "");
      if (text.includes("SUMAS IGUALES LIBRO DIARIO")) {
        foundJournalTotal = true;
        expect(row.getCell(4).value).toBe(8750);
        expect(row.getCell(5).value).toBe(8750);
      }
    });
    expect(foundJournalTotal).toBe(true);

    // Verificar fila de Sumas Iguales del Libro Mayor
    let foundLedgerTotal = false;
    mayor!.eachRow((row) => {
      const text = String(row.getCell(1).value ?? "");
      if (text.includes("SUMAS IGUALES LIBRO MAYOR GENERAL")) {
        foundLedgerTotal = true;
        expect(row.getCell(5).value).toBe(8750);
        expect(row.getCell(6).value).toBe(8750);
        expect(row.getCell(7).value).toBe("CUADRADO");
      }
    });
    expect(foundLedgerTotal).toBe(true);
  });

  it("permite exportar únicamente Libro Diario o únicamente Libro Mayor en 1 sola hoja", async () => {
    const books = buildAccountingBooks({
      entries: SAMPLE_ENTRIES,
      periodStartIso: "2026-12-01",
      periodEndIso: "2026-12-31",
    });

    const onlyJournal = await buildAccountingBooksExcelBuffer({
      book: "diario",
      company: { legalName: "Demo S.A.", rtn: "08019026123456" },
      period: {
        periodLabel: "Diciembre 2026",
        periodStartFormatted: "01/12/2026",
        periodEndFormatted: "31/12/2026",
      },
      books,
    });
    const wbJ = new ExcelJS.Workbook();
    await wbJ.xlsx.load(onlyJournal as unknown as Parameters<typeof wbJ.xlsx.load>[0]);
    expect(wbJ.worksheets.map((s) => s.name)).toEqual(["Libro Diario General"]);

    const onlyLedger = await buildAccountingBooksExcelBuffer({
      book: "mayor",
      company: { legalName: "Demo S.A.", rtn: "08019026123456" },
      period: {
        periodLabel: "Diciembre 2026",
        periodStartFormatted: "01/12/2026",
        periodEndFormatted: "31/12/2026",
      },
      books,
    });
    const wbL = new ExcelJS.Workbook();
    await wbL.xlsx.load(onlyLedger as unknown as Parameters<typeof wbL.xlsx.load>[0]);
    expect(wbL.worksheets.map((s) => s.name)).toEqual(["Libro Mayor General"]);
  });
});
