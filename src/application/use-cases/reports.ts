import { Clock, SystemClock } from "@/application/ports/clock";
import {
  buildInternalPeriodJsonExport,
  buildMonthlyIsvReport,
  DmcPurchaseRowInput,
  exportDmc527Csv,
  exportSalesLedgerCsv,
  SalesLedgerRowInput,
} from "@/domain/sar/exports";
import { prisma } from "@/infrastructure/db/prisma";
import {
  ElectronicDocumentDraft739,
  ElectronicDocumentMapper,
} from "@/infrastructure/fiscal/electronic-document-mapper";
import { TaxTreatment } from "@/domain/sar/tax";

function getMonthRangeStrings(year: number, month: number): { start: string; end: string } {
  const m = String(month).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${year}-${m}-01`,
    end: `${year}-${m}-${String(lastDay).padStart(2, "0")}`,
  };
}

export async function getSalesLedgerRowsForPeriod(
  year: number,
  month: number,
): Promise<SalesLedgerRowInput[]> {
  const { start, end } = getMonthRangeStrings(year, month);

  const [invoices, creditNotes, debitNotes] = await Promise.all([
    prisma.invoice.findMany({
      where: { issueDateHonduras: { gte: start, lte: end } },
      orderBy: [{ issueDateHonduras: "asc" }, { correlative: "asc" }],
    }),
    prisma.creditNote.findMany({
      where: { issueDateHonduras: { gte: start, lte: end } },
      orderBy: [{ issueDateHonduras: "asc" }, { correlative: "asc" }],
    }),
    prisma.debitNote.findMany({
      where: { issueDateHonduras: { gte: start, lte: end } },
      orderBy: [{ issueDateHonduras: "asc" }, { correlative: "asc" }],
    }),
  ]);

  const rows: SalesLedgerRowInput[] = [
    ...invoices.map((inv) => ({
      issueDate: inv.issueDateHonduras,
      documentTypeCode: "01" as const,
      documentTypeName: "Factura",
      documentNumber: inv.documentNumber,
      cai: inv.caiSnapshot,
      status: (inv.status === "ANULADA" ? "ANULADA" : "EMITIDA") as "EMITIDA" | "ANULADA",
      customerName: inv.customerNameSnapshot,
      customerRtnOrId: inv.customerRtnSnapshot ?? inv.customerIdNumberSnapshot ?? "",
      exoneratedAmountCents: inv.exoneratedAmountCents,
      exemptAmountCents: inv.exemptAmountCents,
      zeroRateAmountCents: inv.zeroRateAmountCents,
      taxableBase15Cents: inv.taxableBase15Cents,
      taxableBase18Cents: inv.taxableBase18Cents,
      isv15Cents: inv.isv15Cents,
      isv18Cents: inv.isv18Cents,
      totalCents: inv.totalCents,
      originDocumentNumber: null,
    })),
    ...creditNotes.map((cn) => ({
      issueDate: cn.issueDateHonduras,
      documentTypeCode: "07" as const,
      documentTypeName: "Nota de Crédito",
      documentNumber: cn.documentNumber,
      cai: cn.caiSnapshot,
      status: (cn.status === "ANULADA" ? "ANULADA" : "EMITIDA") as "EMITIDA" | "ANULADA",
      customerName: cn.customerNameSnapshot,
      customerRtnOrId: cn.customerRtnSnapshot ?? "",
      exoneratedAmountCents: cn.exoneratedAmountCents,
      exemptAmountCents: cn.exemptAmountCents,
      zeroRateAmountCents: cn.zeroRateAmountCents,
      taxableBase15Cents: cn.taxableBase15Cents,
      taxableBase18Cents: cn.taxableBase18Cents,
      isv15Cents: cn.isv15Cents,
      isv18Cents: cn.isv18Cents,
      totalCents: cn.totalCents,
      originDocumentNumber: cn.originDocumentNumber,
    })),
    ...debitNotes.map((dn) => ({
      issueDate: dn.issueDateHonduras,
      documentTypeCode: "08" as const,
      documentTypeName: "Nota de Débito",
      documentNumber: dn.documentNumber,
      cai: dn.caiSnapshot,
      status: (dn.status === "ANULADA" ? "ANULADA" : "EMITIDA") as "EMITIDA" | "ANULADA",
      customerName: dn.customerNameSnapshot,
      customerRtnOrId: dn.customerRtnSnapshot ?? "",
      exoneratedAmountCents: dn.exoneratedAmountCents,
      exemptAmountCents: dn.exemptAmountCents,
      zeroRateAmountCents: dn.zeroRateAmountCents,
      taxableBase15Cents: dn.taxableBase15Cents,
      taxableBase18Cents: dn.taxableBase18Cents,
      isv15Cents: dn.isv15Cents,
      isv18Cents: dn.isv18Cents,
      totalCents: dn.totalCents,
      originDocumentNumber: dn.originDocumentNumber,
    })),
  ];

  rows.sort((a, b) => {
    const da = String(a.issueDate);
    const db = String(b.issueDate);
    if (da !== db) return da.localeCompare(db);
    return a.documentNumber.localeCompare(b.documentNumber);
  });

  return rows;
}

export async function getPeriodReportsUseCase(year: number, month: number) {
  const { start, end } = getMonthRangeStrings(year, month);
  const [ledgerRows, purchases] = await Promise.all([
    getSalesLedgerRowsForPeriod(year, month),
    prisma.purchase.findMany({
      where: { accountingDate: { gte: start, lte: end } },
      include: { supplier: true },
      orderBy: [{ accountingDate: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const isvReport = buildMonthlyIsvReport(year, month, ledgerRows);

  const dmcRows: DmcPurchaseRowInput[] = purchases.map((p) => ({
    documentClass: p.documentClass === "OC" ? "OC" : "FA",
    supplierRtn: p.supplier.rtn,
    cai: p.cai,
    documentNumber: p.documentNumber,
    issueDate: p.issueDate,
    accountingDate: p.accountingDate,
    oceNumber: p.oceNumber,
    exemptAmountCents: p.exemptAmountCents,
    resolutionNumber: p.resolutionNumber,
    exoneratedAmountCents: p.exoneratedAmountCents,
    taxableBase15Cents: p.taxableBase15Cents,
    taxableBase18Cents: p.taxableBase18Cents,
    costAmountCents: p.costAmountCents,
    expenseAmountCents: p.expenseAmountCents,
    nonDeductibleAmountCents: p.nonDeductibleAmountCents,
  }));

  return {
    ledgerRows,
    isvReport,
    purchases,
    dmcRows,
  };
}

export async function exportSalesLedgerCsvUseCase(year: number, month: number): Promise<string> {
  const rows = await getSalesLedgerRowsForPeriod(year, month);
  return exportSalesLedgerCsv(rows);
}

export async function exportDmcCsvUseCase(year: number, month: number): Promise<string> {
  const { dmcRows } = await getPeriodReportsUseCase(year, month);
  return exportDmc527Csv(dmcRows);
}

export async function exportInternalPeriodJsonUseCase(
  year: number,
  month: number,
  clock: Clock = new SystemClock(),
): Promise<string> {
  const [company, rows] = await Promise.all([
    prisma.company.findFirstOrThrow(),
    getSalesLedgerRowsForPeriod(year, month),
  ]);

  const payload = buildInternalPeriodJsonExport({
    generatedAtIso: clock.now().toISOString(),
    periodYear: year,
    periodMonth: month,
    emitter: {
      rtn: company.rtn,
      legalName: company.legalName,
      tradeName: company.tradeName,
    },
    documents: rows,
  });

  return JSON.stringify(payload, null, 2);
}

export async function buildElectronicDraftForInvoiceUseCase(
  invoiceId: string,
  clock: Clock = new SystemClock(),
): Promise<ElectronicDocumentDraft739 | null> {
  const inv = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { lines: true },
  });
  if (!inv) return null;

  const mapper = new ElectronicDocumentMapper();
  return mapper.mapToDraftJson(
    {
      documentTypeCode: "01",
      emissionPointId: inv.emissionPointId,
      company: {
        rtn: inv.issuerRtn,
        legalName: inv.issuerLegalName,
        tradeName: inv.issuerTradeName,
        headquartersAddress: inv.issuerHeadquartersAddress,
        establishmentCode: inv.issuerEstablishmentCode,
        establishmentAddress: inv.issuerEstablishmentAddress,
        emissionPointCode: inv.issuerEmissionPointCode,
        phone: inv.issuerPhone,
        email: inv.issuerEmail,
        emissionModality: inv.issuerModality === "IMPRENTA" ? "IMPRENTA" : "AUTOIMPRESOR",
        printerName: inv.issuerPrinterName,
        printerRtn: inv.issuerPrinterRtn,
        printerCertificate: inv.issuerPrinterCertificate,
      },
      customer: {
        customerType:
          inv.customerTypeSnapshot === "OBLIGADO_TRIBUTARIO"
            ? "OBLIGADO_TRIBUTARIO"
            : inv.customerTypeSnapshot === "EXONERADO"
              ? "EXONERADO"
              : "CONSUMIDOR_FINAL",
        name: inv.customerNameSnapshot,
        rtn: inv.customerRtnSnapshot,
        idType: inv.customerIdTypeSnapshot,
        idNumber: inv.customerIdNumberSnapshot,
        address: inv.customerAddressSnapshot,
        exemptPurchaseOrderNumber: inv.exemptPurchaseOrderNumber,
        exoneratedRegistryCertificate: inv.exoneratedRegistryCertificate,
        sagRegistryNumber: inv.sagRegistryNumber,
      },
      lines: inv.lines.map((l) => ({
        productId: l.productId ?? undefined,
        sku: l.sku ?? undefined,
        description: l.description,
        quantity: l.quantity,
        unitPriceCents: l.unitPriceCents,
        taxTreatment: l.taxTreatment as TaxTreatment,
        priceIncludesIsv: l.priceIncludesIsv,
        grossBeforeDiscountCents: l.netBaseCents + l.lineDiscountCents + l.proratedGlobalDiscountCents,
        lineDiscountCents: l.lineDiscountCents,
        proratedGlobalDiscountCents: l.proratedGlobalDiscountCents,
        totalDiscountCents: l.lineDiscountCents + l.proratedGlobalDiscountCents,
        netBaseCents: l.netBaseCents,
        lineIsvCents: l.lineIsvCents,
        lineTotalCents: l.lineTotalCents,
      })),
      totals: {
        grossAmountCents: inv.grossAmountCents,
        discountsAndRebatesCents: inv.discountsAndRebatesCents,
        subtotalCents: inv.subtotalCents,
        exoneratedAmountCents: inv.exoneratedAmountCents,
        exemptAmountCents: inv.exemptAmountCents,
        zeroRateAmountCents: inv.zeroRateAmountCents,
        taxableBase15Cents: inv.taxableBase15Cents,
        taxableBase18Cents: inv.taxableBase18Cents,
        isv15Cents: inv.isv15Cents,
        isv18Cents: inv.isv18Cents,
        totalTaxCents: inv.totalTaxCents,
        totalCents: inv.totalCents,
      },
      amountInWords: inv.amountInWords,
      currency: inv.currency,
      exchangeRate: inv.exchangeRate,
      hasElectronicPayment: inv.hasElectronicPayment,
    },
    {
      generatedAtIso: clock.now().toISOString(),
      documentNumber: inv.documentNumber,
    },
  );
}
