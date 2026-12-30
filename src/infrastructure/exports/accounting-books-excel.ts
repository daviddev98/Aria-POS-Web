import ExcelJS from "exceljs";
import {
  AccountingBooksResult,
  GeneralJournalEntry,
  GeneralLedgerAccountCard,
} from "@/domain/accounting/accounting-books";
import { ChartAccountGroup } from "@/domain/accounting/journal-entries";
import { formatHondurasDate } from "@/domain/sar/dates";
import { formatLempiras } from "@/domain/sar/money";

const LEMPIRAS_NUM_FMT = '"L "#,##0.00;-"L "#,##0.00;"L "0.00';

const GROUP_LABELS: Record<ChartAccountGroup, string> = {
  ACTIVO: "Activo",
  PASIVO: "Pasivo",
  PATRIMONIO: "Patrimonio",
  INGRESO: "Ingreso",
  COSTO_GASTO: "Costo / Gasto",
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "medium", color: { argb: "FF0F172A" } },
  bottom: { style: "double", color: { argb: "FF0F172A" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

export interface AccountingBooksExcelInput {
  book: "diario" | "mayor" | "ambos";
  company: {
    legalName: string;
    rtn: string;
  };
  period: {
    periodLabel: string;
    periodStartFormatted: string;
    periodEndFormatted: string;
  };
  books: AccountingBooksResult;
  filteredJournalEntries?: readonly GeneralJournalEntry[];
  visibleLedgerAccounts?: readonly GeneralLedgerAccountCard[];
}

function addLegalHeader(
  ws: ExcelJS.Worksheet,
  lastColLetter: string,
  title: string,
  company: { legalName: string; rtn: string },
  period: { periodLabel: string; periodStartFormatted: string; periodEndFormatted: string },
) {
  ws.mergeCells(`A1:${lastColLetter}1`);
  const r1 = ws.getCell("A1");
  r1.value = "LIBRO CONTABLE LEGAL · CÓDIGO DE COMERCIO DE HONDURAS (ART. 430–442)";
  r1.font = { size: 9, italic: true, color: { argb: "FF475569" } };
  r1.alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells(`A2:${lastColLetter}2`);
  const r2 = ws.getCell("A2");
  r2.value = company.legalName.toUpperCase();
  r2.font = { size: 14, bold: true, color: { argb: "FF0F172A" } };
  r2.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 22;

  ws.mergeCells(`A3:${lastColLetter}3`);
  const r3 = ws.getCell("A3");
  r3.value = `RTN: ${company.rtn}`;
  r3.font = { name: "Consolas", size: 10, color: { argb: "FF334155" } };
  r3.alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells(`A4:${lastColLetter}4`);
  const r4 = ws.getCell("A4");
  r4.value = title;
  r4.font = { size: 12, bold: true, color: { argb: "FF1E3A8A" } };
  r4.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(4).height = 20;

  ws.mergeCells(`A5:${lastColLetter}5`);
  const r5 = ws.getCell("A5");
  r5.value = `Período: ${period.periodLabel} (${period.periodStartFormatted} al ${period.periodEndFormatted}) · Expresado en Lempiras (L)`;
  r5.font = { size: 10, color: { argb: "FF334155" } };
  r5.alignment = { horizontal: "center", vertical: "middle" };
  r5.border = { bottom: { style: "medium", color: { argb: "FF0F172A" } } };

  ws.addRow([]);
}

function addSignaturesBlock(
  ws: ExcelJS.Worksheet,
  companyLegalName: string,
  leftSpan: [string, string],
  rightSpan: [string, string],
) {
  ws.addRow([]);
  ws.addRow([]);
  const sigRowNum = ws.rowCount + 1;
  ws.addRow([]);

  ws.mergeCells(`${leftSpan[0]}${sigRowNum}:${leftSpan[1]}${sigRowNum}`);
  const leftCell = ws.getCell(`${leftSpan[0]}${sigRowNum}`);
  leftCell.value = "Representante Legal";
  leftCell.font = { size: 10, bold: true, color: { argb: "FF0F172A" } };
  leftCell.alignment = { horizontal: "center" };
  leftCell.border = { top: { style: "thin", color: { argb: "FF0F172A" } } };

  ws.mergeCells(`${rightSpan[0]}${sigRowNum}:${rightSpan[1]}${sigRowNum}`);
  const rightCell = ws.getCell(`${rightSpan[0]}${sigRowNum}`);
  rightCell.value = "Contador Público Colegiado";
  rightCell.font = { size: 10, bold: true, color: { argb: "FF0F172A" } };
  rightCell.alignment = { horizontal: "center" };
  rightCell.border = { top: { style: "thin", color: { argb: "FF0F172A" } } };

  const subRowNum = sigRowNum + 1;
  ws.addRow([]);
  ws.mergeCells(`${leftSpan[0]}${subRowNum}:${leftSpan[1]}${subRowNum}`);
  const leftSub = ws.getCell(`${leftSpan[0]}${subRowNum}`);
  leftSub.value = companyLegalName;
  leftSub.font = { size: 9, color: { argb: "FF475569" } };
  leftSub.alignment = { horizontal: "center" };

  ws.mergeCells(`${rightSpan[0]}${subRowNum}:${rightSpan[1]}${subRowNum}`);
  const rightSub = ws.getCell(`${rightSpan[0]}${subRowNum}`);
  rightSub.value = "Colegio de Peritos Mercantiles y Contadores Públicos";
  rightSub.font = { size: 9, color: { argb: "FF475569" } };
  rightSub.alignment = { horizontal: "center" };
}

function buildJournalWorksheet(workbook: ExcelJS.Workbook, input: AccountingBooksExcelInput) {
  const ws = workbook.addWorksheet("Libro Diario General", {
    views: [{ state: "frozen", ySplit: 7 }],
    pageSetup: {
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  ws.columns = [
    { key: "fecha", width: 14 },
    { key: "codigo", width: 13 },
    { key: "cuenta", width: 58 },
    { key: "debe", width: 18 },
    { key: "haber", width: 18 },
  ];

  addLegalHeader(ws, "E", "LIBRO DIARIO GENERAL", input.company, input.period);

  // Encabezado de tabla (Fila 7)
  const headerRow = ws.addRow([
    "Fecha",
    "Código",
    "Cuenta Contable / Concepto",
    "Debe (L)",
    "Haber (L)",
  ]);
  headerRow.height = 22;
  headerRow.eachCell((cell, colNumber) => {
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    cell.alignment = {
      horizontal: colNumber >= 4 ? "right" : "left",
      vertical: "middle",
    };
    cell.border = THIN_BORDER;
  });

  const entries = input.filteredJournalEntries ?? input.books.journal.entries;
  let sumDebitCents = 0;
  let sumCreditCents = 0;

  if (entries.length === 0) {
    const emptyRow = ws.addRow(["", "", "No hay asientos registrados en el período seleccionado.", "", ""]);
    ws.mergeCells(`A${emptyRow.number}:E${emptyRow.number}`);
    ws.getCell(`A${emptyRow.number}`).alignment = { horizontal: "center" };
    ws.getCell(`A${emptyRow.number}`).font = { italic: true, color: { argb: "FF64748B" } };
  } else {
    for (const entry of entries) {
      sumDebitCents += entry.totalDebitCents;
      sumCreditCents += entry.totalCreditCents;

      // Fila cabecera de asiento (igual a la vista de detalle)
      const seatRow = ws.addRow([
        formatHondurasDate(entry.entryDate),
        entry.seatCode,
        `${entry.description}  ·  Ref: ${entry.reference}  [${entry.sourceLabel}]`,
        "",
        "",
      ]);
      ws.mergeCells(`C${seatRow.number}:E${seatRow.number}`);
      seatRow.height = 20;
      seatRow.eachCell((cell, colNumber) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2F7" } };
        cell.font = {
          bold: true,
          size: 10,
          name: colNumber <= 2 ? "Consolas" : undefined,
          color: { argb: colNumber === 2 ? "FF1D4ED8" : "FF0F172A" },
        };
        cell.alignment = { vertical: "middle", wrapText: colNumber === 3 };
        cell.border = {
          top: { style: "thin", color: { argb: "FF94A3B8" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFE2E8F0" } },
          right: { style: "thin", color: { argb: "FFE2E8F0" } },
        };
      });

      // Líneas Debe / Haber
      for (const line of entry.lines) {
        const isCredit = line.creditCents > 0;
        const label = `${isCredit ? "      " : ""}${line.accountName}${line.memo ? ` (${line.memo})` : ""}`;
        const row = ws.addRow([
          "",
          line.accountCode,
          label,
          line.debitCents > 0 ? line.debitCents / 100 : null,
          line.creditCents > 0 ? line.creditCents / 100 : null,
        ]);

        row.getCell(2).font = { name: "Consolas", size: 10 };
        row.getCell(3).font = { size: 10, bold: !isCredit };
        row.getCell(3).alignment = { wrapText: true, vertical: "middle" };

        const debitCell = row.getCell(4);
        debitCell.numFmt = LEMPIRAS_NUM_FMT;
        debitCell.alignment = { horizontal: "right", vertical: "middle" };
        debitCell.font = { size: 10 };

        const creditCell = row.getCell(5);
        creditCell.numFmt = LEMPIRAS_NUM_FMT;
        creditCell.alignment = { horizontal: "right", vertical: "middle" };
        creditCell.font = { size: 10 };

        row.eachCell({ includeEmpty: true }, (cell) => {
          cell.border = THIN_BORDER;
        });
      }
    }
  }

  // Fila Sumas Iguales del Libro Diario
  const totalRow = ws.addRow([
    `SUMAS IGUALES LIBRO DIARIO (${entries.length} asientos)`,
    "",
    "",
    sumDebitCents / 100,
    sumCreditCents / 100,
  ]);
  ws.mergeCells(`A${totalRow.number}:C${totalRow.number}`);
  totalRow.height = 24;
  totalRow.getCell(1).alignment = { horizontal: "right", vertical: "middle" };
  totalRow.getCell(4).numFmt = LEMPIRAS_NUM_FMT;
  totalRow.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
  totalRow.getCell(5).numFmt = LEMPIRAS_NUM_FMT;
  totalRow.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
  totalRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    cell.border = TOTAL_BORDER;
  });

  addSignaturesBlock(ws, input.company.legalName, ["A", "B"], ["D", "E"]);
}

function buildLedgerWorksheet(workbook: ExcelJS.Workbook, input: AccountingBooksExcelInput) {
  const ws = workbook.addWorksheet("Libro Mayor General", {
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  ws.columns = [
    { key: "fecha", width: 13 },
    { key: "asiento", width: 12 },
    { key: "referencia", width: 22 },
    { key: "concepto", width: 48 },
    { key: "debe", width: 17 },
    { key: "haber", width: 17 },
    { key: "saldo", width: 18 },
  ];

  addLegalHeader(ws, "G", "LIBRO MAYOR GENERAL", input.company, input.period);

  const accounts =
    input.visibleLedgerAccounts ??
    input.books.ledger.accounts.filter(
      (a) => a.movements.length > 0 || a.openingBalanceCents !== 0,
    );

  let grandDebitCents = 0;
  let grandCreditCents = 0;

  for (const acc of accounts) {
    grandDebitCents += acc.periodDebitCents;
    grandCreditCents += acc.periodCreditCents;

    // Cabecera de Tarjeta / Folio de Mayor
    const cardHeader = ws.addRow([
      acc.code,
      `${acc.name}  ·  ${GROUP_LABELS[acc.group]} (${acc.normalSide === "DEBIT" ? "Naturaleza Deudora" : "Naturaleza Acreedora"})`,
      "",
      "",
      `Saldo ant.: ${formatLempiras(acc.openingBalanceCents)}`,
      `Saldo final: ${formatLempiras(acc.closingBalanceCents)}`,
      "",
    ]);
    ws.mergeCells(`B${cardHeader.number}:D${cardHeader.number}`);
    ws.mergeCells(`F${cardHeader.number}:G${cardHeader.number}`);
    cardHeader.height = 22;
    cardHeader.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      cell.font = {
        bold: true,
        size: 10,
        name: colNumber === 1 ? "Consolas" : undefined,
        color: { argb: "FFFFFFFF" },
      };
      cell.alignment = {
        horizontal: colNumber >= 5 ? "right" : "left",
        vertical: "middle",
      };
    });

    // Sub-encabezado de columnas de la tarjeta
    const colHead = ws.addRow([
      "Fecha",
      "Asiento",
      "Referencia",
      "Concepto / Detalle",
      "Debe (L)",
      "Haber (L)",
      "Saldo (L)",
    ]);
    colHead.height = 19;
    colHead.eachCell((cell, colNumber) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      cell.font = { bold: true, size: 9, color: { argb: "FF0F172A" } };
      cell.alignment = { horizontal: colNumber >= 5 ? "right" : "left", vertical: "middle" };
      cell.border = THIN_BORDER;
    });

    // Fila de Saldo Anterior (APERTURA)
    const openRow = ws.addRow([
      input.period.periodStartFormatted,
      "APERTURA",
      "—",
      "Saldo anterior al inicio del período",
      null,
      null,
      acc.openingBalanceCents / 100,
    ]);
    openRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      cell.font = {
        size: 9,
        italic: colNumber < 7,
        bold: colNumber === 7,
        name: colNumber === 2 ? "Consolas" : undefined,
        color: { argb: colNumber === 7 ? "FF0F172A" : "FF475569" },
      };
      cell.border = THIN_BORDER;
      if (colNumber === 7) {
        cell.numFmt = LEMPIRAS_NUM_FMT;
        cell.alignment = { horizontal: "right", vertical: "middle" };
      }
    });

    // Movimientos cronológicos de la cuenta
    if (acc.movements.length === 0) {
      const emptyRow = ws.addRow(["", "", "", "Sin movimientos durante el período.", "", "", ""]);
      ws.mergeCells(`A${emptyRow.number}:G${emptyRow.number}`);
      ws.getCell(`A${emptyRow.number}`).alignment = { horizontal: "center" };
      ws.getCell(`A${emptyRow.number}`).font = { size: 9, italic: true, color: { argb: "FF64748B" } };
      ws.getCell(`A${emptyRow.number}`).border = THIN_BORDER;
    } else {
      for (const mov of acc.movements) {
        const movRow = ws.addRow([
          formatHondurasDate(mov.entryDate),
          mov.seatCode,
          mov.reference,
          mov.memo ? `${mov.description} · ${mov.memo}` : mov.description,
          mov.debitCents > 0 ? mov.debitCents / 100 : null,
          mov.creditCents > 0 ? mov.creditCents / 100 : null,
          mov.runningBalanceCents / 100,
        ]);
        movRow.getCell(2).font = { name: "Consolas", size: 9, bold: true };
        movRow.getCell(3).font = { name: "Consolas", size: 9, color: { argb: "FF475569" } };
        movRow.getCell(4).font = { size: 9 };
        movRow.getCell(4).alignment = { wrapText: true, vertical: "middle" };

        for (const colIdx of [5, 6, 7]) {
          const c = movRow.getCell(colIdx);
          c.numFmt = LEMPIRAS_NUM_FMT;
          c.alignment = { horizontal: "right", vertical: "middle" };
          c.font = { size: 9, bold: colIdx === 7 };
        }
        movRow.eachCell({ includeEmpty: true }, (cell) => {
          cell.border = THIN_BORDER;
        });
      }
    }

    // Pie de totales de la tarjeta
    const footRow = ws.addRow([
      `TOTALES DEL PERÍODO Y SALDO FINAL (${acc.code})`,
      "",
      "",
      "",
      acc.periodDebitCents / 100,
      acc.periodCreditCents / 100,
      acc.closingBalanceCents / 100,
    ]);
    ws.mergeCells(`A${footRow.number}:D${footRow.number}`);
    footRow.height = 20;
    footRow.getCell(1).alignment = { horizontal: "right", vertical: "middle" };
    for (const colIdx of [5, 6, 7]) {
      const c = footRow.getCell(colIdx);
      c.numFmt = LEMPIRAS_NUM_FMT;
      c.alignment = { horizontal: "right", vertical: "middle" };
    }
    footRow.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { bold: true, size: 9, color: { argb: "FF0F172A" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2F7" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FF64748B" } },
        bottom: { style: "medium", color: { argb: "FF0F172A" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };
    });

    ws.addRow([]);
  }

  // Fila Consolidada de Sumas Iguales del Libro Mayor
  const summaryRow = ws.addRow([
    `SUMAS IGUALES LIBRO MAYOR GENERAL (${accounts.length} cuentas)`,
    "",
    "",
    "",
    grandDebitCents / 100,
    grandCreditCents / 100,
    grandDebitCents === grandCreditCents ? "CUADRADO" : "VERIFICAR",
  ]);
  ws.mergeCells(`A${summaryRow.number}:D${summaryRow.number}`);
  summaryRow.height = 24;
  summaryRow.getCell(1).alignment = { horizontal: "right", vertical: "middle" };
  summaryRow.getCell(5).numFmt = LEMPIRAS_NUM_FMT;
  summaryRow.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
  summaryRow.getCell(6).numFmt = LEMPIRAS_NUM_FMT;
  summaryRow.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
  summaryRow.getCell(7).alignment = { horizontal: "center", vertical: "middle" };
  summaryRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    cell.border = TOTAL_BORDER;
  });

  addSignaturesBlock(ws, input.company.legalName, ["A", "C"], ["E", "G"]);
}

/**
 * Genera un archivo Excel (.xlsx) con el formato legal exacto de Libro Diario General,
 * Libro Mayor General o ambos (en hojas separadas).
 */
export async function buildAccountingBooksExcelBuffer(
  input: AccountingBooksExcelInput,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aria — Contabilidad SAR Honduras";
  workbook.created = new Date();

  if (input.book === "diario" || input.book === "ambos") {
    buildJournalWorksheet(workbook, input);
  }
  if (input.book === "mayor" || input.book === "ambos") {
    buildLedgerWorksheet(workbook, input);
  }

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(rawBuffer);
}
