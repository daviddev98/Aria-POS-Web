import { describe, expect, it } from "vitest";
import {
  buildInternalPeriodJsonExport,
  buildMonthlyIsvReport,
  DMC_527_52_CONFIG,
  escapeCsvCell,
  exportDmc527Csv,
  exportSalesLedgerCsv,
  UTF8_BOM,
} from "@/domain/sar/exports";

describe("exports (Libro de ventas, ISV mensual, DMC 527-52 y JSON interno)", () => {
  it("escapa correctamente comas, comillas y saltos de línea en CSV con BOM UTF-8", () => {
    expect(escapeCsvCell("Simple")).toBe("Simple");
    expect(escapeCsvCell('Distribuidora "La Ceiba", S. de R.L.')).toBe(
      '"Distribuidora ""La Ceiba"", S. de R.L."',
    );
    expect(escapeCsvCell("Línea 1\nLínea 2")).toBe('"Línea 1\nLínea 2"');
  });

  it("genera Libro de Ventas CSV con anuladas en cero y notas de crédito en negativo", () => {
    const csv = exportSalesLedgerCsv([
      {
        issueDate: "2026-10-05",
        documentTypeCode: "01",
        documentTypeName: "Factura",
        documentNumber: "000-001-01-00000001",
        cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
        status: "EMITIDA",
        customerName: 'Comercial "Norte", S.A.',
        customerRtnOrId: "08011999123456",
        exoneratedAmountCents: 0,
        exemptAmountCents: 0,
        zeroRateAmountCents: 0,
        taxableBase15Cents: 100_000,
        taxableBase18Cents: 0,
        isv15Cents: 15_000,
        isv18Cents: 0,
        totalCents: 115_000,
      },
      {
        issueDate: "2026-10-06",
        documentTypeCode: "01",
        documentTypeName: "Factura",
        documentNumber: "000-001-01-00000002",
        cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
        status: "ANULADA",
        customerName: "CONSUMIDOR FINAL",
        customerRtnOrId: "",
        exoneratedAmountCents: 0,
        exemptAmountCents: 0,
        zeroRateAmountCents: 0,
        taxableBase15Cents: 50_000,
        taxableBase18Cents: 0,
        isv15Cents: 7_500,
        isv18Cents: 0,
        totalCents: 57_500,
      },
      {
        issueDate: "2026-10-08",
        documentTypeCode: "07",
        documentTypeName: "Nota de Crédito",
        documentNumber: "000-001-07-00000001",
        cai: "29BC35-FE2000-2E87F1-743E19-25BDBG-8C",
        status: "EMITIDA",
        customerName: 'Comercial "Norte", S.A.',
        customerRtnOrId: "08011999123456",
        originDocumentNumber: "000-001-01-00000001",
        exoneratedAmountCents: 0,
        exemptAmountCents: 0,
        zeroRateAmountCents: 0,
        taxableBase15Cents: 20_000,
        taxableBase18Cents: 0,
        isv15Cents: 3_000,
        isv18Cents: 0,
        totalCents: 23_000,
      },
    ]);

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain("05/10/2026,Factura,01,000-001-01-00000001");
    expect(csv).toContain('"Comercial ""Norte"", S.A."');
    expect(csv).toContain(",ANULADA,CONSUMIDOR FINAL,,,0.00,0.00,0.00,0.00,0.00,0.00,0.00,0.00");
    expect(csv).toContain("-200.00,0.00,-30.00,0.00,-230.00");
  });

  it("construye el resumen mensual de ISV con fechas de vencimiento ISV y DMC", () => {
    const report = buildMonthlyIsvReport(2026, 12, [
      {
        issueDate: "2026-12-10",
        documentTypeCode: "01",
        documentTypeName: "Factura",
        documentNumber: "000-001-01-00000001",
        cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
        status: "EMITIDA",
        customerName: "Cliente",
        customerRtnOrId: "08011999123456",
        exoneratedAmountCents: 0,
        exemptAmountCents: 0,
        zeroRateAmountCents: 0,
        taxableBase15Cents: 100_000,
        taxableBase18Cents: 50_000,
        isv15Cents: 15_000,
        isv18Cents: 9_000,
        totalCents: 174_000,
      },
    ]);

    expect(report.isvDueDateFormatted).toBe("10/01/2027");
    expect(report.dmcDueDateFormatted).toBe("08/01/2027");
    expect(report.summary.totalIsvDebitCents).toBe(24_000);
  });

  it("genera CSV de apoyo DMC 527-52 con encabezados oficiales, RTN sin guiones, fechas DD/MM/AAAA y plecas", () => {
    const csv = exportDmc527Csv([
      {
        documentClass: "FA",
        supplierRtn: "0801-9005-123456",
        cai: "19ab25-ed1000-1d76e0-632d08-14acaf-9d",
        documentNumber: "001-007-01-00000001",
        issueDate: "2026-10-02",
        accountingDate: "2026-10-03",
        exemptAmountCents: 0,
        exoneratedAmountCents: 0,
        taxableBase15Cents: 200_000,
        taxableBase18Cents: 0,
        costAmountCents: 200_000,
        expenseAmountCents: 0,
        nonDeductibleAmountCents: 0,
      },
      {
        documentClass: "OC",
        supplierRtn: "08019009876543",
        documentNumber: "REC-2026-99",
        issueDate: "2026-10-04",
        accountingDate: "2026-10-04",
        exemptAmountCents: 50_000,
        exoneratedAmountCents: 0,
        taxableBase15Cents: 0,
        taxableBase18Cents: 0,
        costAmountCents: 0,
        expenseAmountCents: 50_000,
        nonDeductibleAmountCents: 0,
      },
    ]);

    const lines = csv.replace(UTF8_BOM, "").trim().split("\r\n");
    expect(lines[0]).toBe(DMC_527_52_CONFIG.columns.join(","));
    expect(lines[1]).toContain(
      "FA-Factura,08019005123456,19AB25-ED1000-1D76E0-632D08-14ACAF-9D,001/007/01/00000001,,02/10/2026,03/10/2026",
    );
    expect(lines[2]).toContain("OC-Otros comprobantes de pago,08019009876543,,,REC-2026-99,04/10/2026,04/10/2026");
  });

  it("marca explícitamente la exportación JSON interna como NO_OFICIAL", () => {
    const jsonExport = buildInternalPeriodJsonExport({
      generatedAtIso: "2026-10-20T12:00:00.000Z",
      periodYear: 2026,
      periodMonth: 10,
      emitter: {
        rtn: "08019026123456",
        legalName: "Distribuidora La Ceiba, S. de R.L.",
        tradeName: "Distribuidora La Ceiba",
      },
      documents: [],
    });

    expect(jsonExport.formatStatus).toBe("NO_OFICIAL");
    expect(jsonExport.notice).toContain("NO es un JSON Schema oficial");
  });
});
