import { parseCai } from "./cai";
import { computePeriodTaxSummary, FiscalDocumentStatus, PeriodTaxSummary } from "./credit-debit-notes";
import { formatHondurasDate, getDmcDueDate, getIsvDueDate } from "./dates";
import { formatDocumentNumberForDmc } from "./document-number";
import { Cents, formatPlainDecimal } from "./money";
import { parseRtn } from "./rtn";

export const UTF8_BOM = "\uFEFF";

/**
 * Escapa un valor para CSV estándar RFC 4180 (siempre seguro para comas, comillas y saltos de línea).
 */
export function escapeCsvCell(value: string): string {
  const needsQuotes = /[",\r\n]/.test(value);
  if (!needsQuotes) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

export function buildCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const lines: string[] = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${UTF8_BOM}${lines.join("\r\n")}\r\n`;
}

export interface SalesLedgerRowInput {
  issueDate: Date | string;
  documentTypeCode: "01" | "07" | "08";
  documentTypeName: string;
  documentNumber: string;
  cai: string;
  status: FiscalDocumentStatus;
  customerName: string;
  customerRtnOrId: string;
  exoneratedAmountCents: Cents;
  exemptAmountCents: Cents;
  zeroRateAmountCents: Cents;
  taxableBase15Cents: Cents;
  taxableBase18Cents: Cents;
  isv15Cents: Cents;
  isv18Cents: Cents;
  totalCents: Cents;
  originDocumentNumber?: string | null;
}

export const SALES_LEDGER_HEADERS = [
  "Fecha de emisión",
  "Tipo",
  "Código",
  "N.º de documento",
  "CAI",
  "Estado",
  "Cliente",
  "RTN / Identificación",
  "Comprobante origen",
  "Importe exonerado",
  "Importe exento",
  "Importe tasa cero",
  "Base gravada 15 %",
  "Base gravada 18 %",
  "ISV 15 %",
  "ISV 18 %",
  "Total",
] as const;

export function exportSalesLedgerCsv(rows: readonly SalesLedgerRowInput[]): string {
  const csvRows = rows.map((row) => {
    const sign = row.status === "ANULADA" ? 0 : row.documentTypeCode === "07" ? -1 : 1;
    const fmt = (cents: Cents) => formatPlainDecimal(sign * cents);
    return [
      formatHondurasDate(row.issueDate),
      row.documentTypeName,
      row.documentTypeCode,
      row.documentNumber,
      row.cai,
      row.status,
      row.customerName,
      row.customerRtnOrId,
      row.originDocumentNumber ?? "",
      fmt(row.exoneratedAmountCents),
      fmt(row.exemptAmountCents),
      fmt(row.zeroRateAmountCents),
      fmt(row.taxableBase15Cents),
      fmt(row.taxableBase18Cents),
      fmt(row.isv15Cents),
      fmt(row.isv18Cents),
      fmt(row.totalCents),
    ];
  });

  return buildCsvDocument(SALES_LEDGER_HEADERS, csvRows);
}

export interface MonthlyIsvReport {
  periodYear: number;
  periodMonth: number;
  isvDueDateFormatted: string;
  dmcDueDateFormatted: string;
  summary: PeriodTaxSummary;
}

export function buildMonthlyIsvReport(
  periodYear: number,
  periodMonth: number,
  rows: readonly SalesLedgerRowInput[],
): MonthlyIsvReport {
  const invoices = rows.filter((r) => r.documentTypeCode === "01");
  const creditNotes = rows.filter((r) => r.documentTypeCode === "07");
  const debitNotes = rows.filter((r) => r.documentTypeCode === "08");

  return {
    periodYear,
    periodMonth,
    isvDueDateFormatted: formatHondurasDate(getIsvDueDate(periodYear, periodMonth)),
    dmcDueDateFormatted: formatHondurasDate(getDmcDueDate(periodYear, periodMonth)),
    summary: computePeriodTaxSummary(invoices, creditNotes, debitNotes),
  };
}

/**
 * Configuración versionada de columnas para la hoja 527-52
 * "Detalle de Compras Locales y Otros Comprobantes de Pago" (Ayuda DMC SAR agosto 2026).
 * El MVP NO presenta la DMC ante el SAR; genera un archivo CSV de apoyo.
 */
export const DMC_527_52_CONFIG = {
  version: "2026-08",
  sheetCode: "527-52",
  sheetName: "Detalle de Compras Locales y Otros Comprobantes de Pago",
  columns: [
    "600-Clase de documento",
    "200-RTN",
    "7-CAI",
    "8-N.º de documento",
    "71-N.º de documento",
    "900-Fecha de emisión",
    "100-Fecha contable",
    "140-N.º OCE",
    "110-Importe exento",
    "130-N.º de resolución",
    "120-Importe exonerado",
    "1511-Importe base 15 %",
    "1611-Importe base 18 %",
    "270-Monto al costo",
    "280-Monto al gasto",
    "290-Valor no deducible",
  ],
} as const;

export type DmcDocumentClass = "FA" | "OC";

export interface DmcPurchaseRowInput {
  documentClass: DmcDocumentClass;
  supplierRtn: string;
  cai?: string | null;
  documentNumber: string;
  issueDate: Date | string;
  accountingDate: Date | string;
  oceNumber?: string | null;
  exemptAmountCents: Cents;
  resolutionNumber?: string | null;
  exoneratedAmountCents: Cents;
  taxableBase15Cents: Cents;
  taxableBase18Cents: Cents;
  costAmountCents: Cents;
  expenseAmountCents: Cents;
  nonDeductibleAmountCents: Cents;
}

function formatOptionalAmount(cents: Cents): string {
  return cents === 0 ? "" : formatPlainDecimal(cents);
}

/**
 * Genera el CSV de apoyo para la DMC 527-52:
 * - Todos los campos como texto.
 * - RTN de 14 dígitos sin guiones.
 * - Fechas en formato DD/MM/AAAA.
 * - Para FA-Factura: CAI con guiones y N.º de documento con plecas (001/007/01/00000001).
 * - Para OC-Otros comprobantes: N.º de documento en columna 71-N.º de documento.
 */
export function exportDmc527Csv(purchases: readonly DmcPurchaseRowInput[]): string {
  const rows = purchases.map((p) => {
    const normalizedRtn = parseRtn(p.supplierRtn, "supplierRtn");
    const isFactura = p.documentClass === "FA";
    const cai = isFactura && p.cai ? parseCai(p.cai, undefined, "cai") : "";
    const faDocumentNumber = isFactura ? formatDocumentNumberForDmc(p.documentNumber) : "";
    const ocDocumentNumber = isFactura ? "" : p.documentNumber.trim();

    return [
      isFactura ? "FA-Factura" : "OC-Otros comprobantes de pago",
      normalizedRtn,
      cai,
      faDocumentNumber,
      ocDocumentNumber,
      formatHondurasDate(p.issueDate),
      formatHondurasDate(p.accountingDate),
      p.oceNumber?.trim() ?? "",
      formatOptionalAmount(p.exemptAmountCents),
      p.resolutionNumber?.trim() ?? "",
      formatOptionalAmount(p.exoneratedAmountCents),
      formatOptionalAmount(p.taxableBase15Cents),
      formatOptionalAmount(p.taxableBase18Cents),
      formatOptionalAmount(p.costAmountCents),
      formatOptionalAmount(p.expenseAmountCents),
      formatOptionalAmount(p.nonDeductibleAmountCents),
    ];
  });

  return buildCsvDocument(DMC_527_52_CONFIG.columns, rows);
}

export interface InternalJsonPeriodExport {
  formatStatus: "NO_OFICIAL";
  notice: string;
  generatedAtIso: string;
  period: { year: number; month: number };
  emitter: {
    rtn: string;
    legalName: string;
    tradeName: string;
  };
  documents: readonly SalesLedgerRowInput[];
}

export function buildInternalPeriodJsonExport(input: {
  generatedAtIso: string;
  periodYear: number;
  periodMonth: number;
  emitter: { rtn: string; legalName: string; tradeName: string };
  documents: readonly SalesLedgerRowInput[];
}): InternalJsonPeriodExport {
  return {
    formatStatus: "NO_OFICIAL",
    notice:
      "Exportación JSON interna de respaldo (art. 54-A Acuerdo 739-2026). Este esquema NO es un JSON Schema oficial del SAR; el SAR aún no ha publicado los protocolos técnicos oficiales.",
    generatedAtIso: input.generatedAtIso,
    period: { year: input.periodYear, month: input.periodMonth },
    emitter: input.emitter,
    documents: input.documents,
  };
}
