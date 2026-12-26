import { Clock, SystemClock } from "@/application/ports/clock";
import { EmitInvoiceDto, emitInvoiceSchema } from "@/application/dto/schemas";
import { FiscalDocumentDraft, FiscalMode } from "@/application/ports/fiscal-emitter";
import { deductStockMilliUnits } from "@/domain/inventory/stock";
import { settlePayments } from "@/domain/sales/cash-session";
import { amountInWordsLempiras } from "@/domain/sar/amount-in-words";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { DomainError } from "@/domain/sar/errors";
import { calculateInvoiceTotals } from "@/domain/sar/invoice-calculator";
import { normalizeRtn } from "@/domain/sar/rtn";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";
import { createFiscalEmitter, resolveFiscalMode } from "@/infrastructure/fiscal/fiscal-emitter";
import { PrismaCaiAllocator } from "@/infrastructure/fiscal/prisma-cai-allocator";

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map((v) => Number.parseInt(v, 10));
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export async function emitInvoiceUseCase(rawInput: EmitInvoiceDto, clock: Clock = new SystemClock()) {
  const input = emitInvoiceSchema.parse(rawInput);

  // 1. Cálculo puro de líneas e impuestos en centavos
  const calculated = calculateInvoiceTotals(input.lines, input.globalDiscountCents);
  const amountInWords = amountInWordsLempiras(calculated.totals.totalCents);

  // 2. Validar pagos (simples o mixtos)
  const paymentSettlement = settlePayments(calculated.totals.totalCents, input.payments);
  const isCreditSale = paymentSettlement.creditAmountCents > 0;
  const hasElectronicPayment = input.payments.some(
    (p) => p.method === "TARJETA" || p.method === "TRANSFERENCIA",
  );

  // 3. Transacción atómica: validación CAI + asignación correlativo + factura + stock + pagos + CxC + bitácora
  return prisma.$transaction(async (tx) => {
    const emissionPoint = await tx.emissionPoint.findUnique({
      where: { id: input.emissionPointId },
      include: {
        establishment: {
          include: { company: true },
        },
      },
    });
    if (!emissionPoint) {
      throw new DomainError("VALIDATION_ERROR", "Punto de emisión no encontrado.");
    }

    const company = emissionPoint.establishment.company;
    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    if (!actor) {
      throw new DomainError("VALIDATION_ERROR", "Usuario emisor no encontrado.");
    }

    if (isCreditSale && !input.customerId) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Las ventas al crédito requieren seleccionar un cliente registrado para generar la cuenta por cobrar.",
        { field: "customerId" },
      );
    }

    const normalizedCustomerName =
      input.customerName && input.customerName.trim().length > 0
        ? input.customerName.trim()
        : input.customerType === "CONSUMIDOR_FINAL"
          ? "CONSUMIDOR FINAL"
          : "";

    const normalizedCustomerRtn =
      input.customerRtn && input.customerRtn.trim().length > 0
        ? normalizeRtn(input.customerRtn)
        : null;

    const draft: FiscalDocumentDraft = {
      documentTypeCode: "01",
      emissionPointId: emissionPoint.id,
      company: {
        rtn: company.rtn,
        legalName: company.legalName,
        tradeName: company.tradeName,
        headquartersAddress: company.headquartersAddress,
        establishmentCode: emissionPoint.establishment.code,
        establishmentAddress: emissionPoint.establishment.address,
        emissionPointCode: emissionPoint.code,
        phone: company.phone,
        email: company.email,
        emissionModality: company.emissionModality === "IMPRENTA" ? "IMPRENTA" : "AUTOIMPRESOR",
        printerName: company.printerName,
        printerRtn: company.printerRtn,
        printerCertificate: company.printerCertificate,
      },
      customer: {
        customerType: input.customerType,
        name: normalizedCustomerName,
        rtn: normalizedCustomerRtn,
        idType: input.customerIdType ?? null,
        idNumber: input.customerIdNumber ?? null,
        address: input.customerAddress ?? null,
        exemptPurchaseOrderNumber: input.exemptPurchaseOrderNumber ?? null,
        exoneratedRegistryCertificate: input.exoneratedRegistryCertificate ?? null,
        sagRegistryNumber: input.sagRegistryNumber ?? null,
      },
      lines: calculated.lines,
      totals: calculated.totals,
      amountInWords,
      currency: input.currency,
      exchangeRate: input.exchangeRate ?? null,
      hasElectronicPayment,
    };

    const mode: FiscalMode = resolveFiscalMode(company.fiscalMode);
    const emitter = createFiscalEmitter({
      mode,
      caiAllocator: new PrismaCaiAllocator(tx),
      clock,
      fiscalConfig: {
        consumerFinalThresholdCents: company.consumerFinalThresholdCents,
        caiThresholds: {
          warningRemainingPercent: company.caiWarnPercent,
          criticalRemainingPercent: company.caiCritPercent,
          warningDaysRemaining: company.caiWarnDays,
          criticalDaysRemaining: company.caiCritDays,
        },
      },
    });

    const emission = await emitter.issue(draft);
    const issuedAt = new Date(emission.issuedAtIso);
    const issueDateHonduras = formatIsoCalendarDate(issuedAt);

    // Descontar inventario de productos vinculados
    for (const line of calculated.lines) {
      if (!line.productId) continue;
      const product = await tx.product.findUnique({ where: { id: line.productId } });
      if (!product) continue;
      const nextStock = deductStockMilliUnits(product.stockMilliUnits, line.quantity, {
        allowNegative: false,
        productName: product.name,
      });
      await tx.product.update({
        where: { id: product.id },
        data: { stockMilliUnits: nextStock },
      });
    }

    // Construir resumen de impuestos
    const taxSummariesData: Array<{
      taxTreatment: string;
      taxableBaseCents: number;
      taxRatePercent: number;
      taxAmountCents: number;
    }> = [];
    if (calculated.totals.exoneratedAmountCents > 0) {
      taxSummariesData.push({
        taxTreatment: "EXONERADO",
        taxableBaseCents: calculated.totals.exoneratedAmountCents,
        taxRatePercent: 0,
        taxAmountCents: 0,
      });
    }
    if (calculated.totals.exemptAmountCents > 0) {
      taxSummariesData.push({
        taxTreatment: "EXENTO",
        taxableBaseCents: calculated.totals.exemptAmountCents,
        taxRatePercent: 0,
        taxAmountCents: 0,
      });
    }
    if (calculated.totals.zeroRateAmountCents > 0) {
      taxSummariesData.push({
        taxTreatment: "TASA_CERO",
        taxableBaseCents: calculated.totals.zeroRateAmountCents,
        taxRatePercent: 0,
        taxAmountCents: 0,
      });
    }
    if (calculated.totals.taxableBase15Cents > 0) {
      taxSummariesData.push({
        taxTreatment: "GRAVADO_15",
        taxableBaseCents: calculated.totals.taxableBase15Cents,
        taxRatePercent: 15,
        taxAmountCents: calculated.totals.isv15Cents,
      });
    }
    if (calculated.totals.taxableBase18Cents > 0) {
      taxSummariesData.push({
        taxTreatment: "GRAVADO_18",
        taxableBaseCents: calculated.totals.taxableBase18Cents,
        taxRatePercent: 18,
        taxAmountCents: calculated.totals.isv18Cents,
      });
    }

    // Persistir factura inmutable con snapshots
    const invoice = await tx.invoice.create({
      data: {
        documentTypeCode: "01",
        documentNumber: emission.documentNumber,
        correlative: emission.correlative,
        status: "EMITIDA",
        issuedAt,
        issueDateHonduras,
        emissionPointId: emissionPoint.id,
        caiAuthorizationId: emission.caiAuthorizationId,
        customerId: input.customerId ?? null,
        cashSessionId: input.cashSessionId ?? null,
        userId: actor.id,

        issuerRtn: company.rtn,
        issuerLegalName: company.legalName,
        issuerTradeName: company.tradeName,
        issuerHeadquartersAddress: company.headquartersAddress,
        issuerEstablishmentCode: emissionPoint.establishment.code,
        issuerEstablishmentAddress: emissionPoint.establishment.address,
        issuerEmissionPointCode: emissionPoint.code,
        issuerPhone: company.phone,
        issuerEmail: company.email,
        issuerModality: company.emissionModality,
        issuerPrinterName: company.printerName,
        issuerPrinterRtn: company.printerRtn,
        issuerPrinterCertificate: company.printerCertificate,

        caiSnapshot: emission.cai,
        caiRangeStartFormatted: emission.rangeStartFormatted,
        caiRangeEndFormatted: emission.rangeEndFormatted,
        caiExpirationDate: emission.expirationDateIso,

        customerTypeSnapshot: input.customerType,
        customerNameSnapshot: normalizedCustomerName,
        customerRtnSnapshot: normalizedCustomerRtn,
        customerIdTypeSnapshot: input.customerIdType ?? null,
        customerIdNumberSnapshot: input.customerIdNumber ?? null,
        customerAddressSnapshot: input.customerAddress ?? null,
        exemptPurchaseOrderNumber: input.exemptPurchaseOrderNumber ?? null,
        exoneratedRegistryCertificate: input.exoneratedRegistryCertificate ?? null,
        sagRegistryNumber: input.sagRegistryNumber ?? null,

        currency: input.currency,
        exchangeRate: input.exchangeRate ?? null,
        hasElectronicPayment,
        grossAmountCents: calculated.totals.grossAmountCents,
        discountsAndRebatesCents: calculated.totals.discountsAndRebatesCents,
        subtotalCents: calculated.totals.subtotalCents,
        exoneratedAmountCents: calculated.totals.exoneratedAmountCents,
        exemptAmountCents: calculated.totals.exemptAmountCents,
        zeroRateAmountCents: calculated.totals.zeroRateAmountCents,
        taxableBase15Cents: calculated.totals.taxableBase15Cents,
        taxableBase18Cents: calculated.totals.taxableBase18Cents,
        isv15Cents: calculated.totals.isv15Cents,
        isv18Cents: calculated.totals.isv18Cents,
        totalTaxCents: calculated.totals.totalTaxCents,
        totalCents: calculated.totals.totalCents,
        amountInWords,
        changeCents: paymentSettlement.changeCents,
        isCreditSale,
        isDemo: company.isDemoMode,

        lines: {
          create: calculated.lines.map((line) => ({
            productId: line.productId ?? null,
            sku: line.sku ?? null,
            description: line.description,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            taxTreatment: line.taxTreatment,
            priceIncludesIsv: line.priceIncludesIsv,
            lineDiscountCents: line.lineDiscountCents,
            proratedGlobalDiscountCents: line.proratedGlobalDiscountCents,
            netBaseCents: line.netBaseCents,
            lineIsvCents: line.lineIsvCents,
            lineTotalCents: line.lineTotalCents,
          })),
        },
        taxSummaries: {
          create: taxSummariesData,
        },
        payments: {
          create: input.payments.map((p) => ({
            cashSessionId: input.cashSessionId ?? null,
            method: p.method,
            amountCents: p.amountCents,
            reference: p.reference ?? null,
          })),
        },
      },
      include: {
        lines: true,
        payments: true,
      },
    });

    // Crear cuenta por cobrar si existe pago al crédito
    if (isCreditSale && input.customerId) {
      const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
      const creditDays = input.creditDays ?? customer?.creditDays ?? 30;
      await tx.receivable.create({
        data: {
          invoiceId: invoice.id,
          customerId: input.customerId,
          originalAmountCents: paymentSettlement.creditAmountCents,
          paidAmountCents: 0,
          dueDate: addDaysToIsoDate(issueDateHonduras, creditDays),
        },
      });
    }

    // Registrar en bitácora inmutable
    await appendAuditEntry(tx, {
      eventType: "INVOICE_ISSUED",
      entityType: "Invoice",
      entityId: invoice.id,
      payload: {
        documentNumber: invoice.documentNumber,
        cai: invoice.caiSnapshot,
        customerName: invoice.customerNameSnapshot,
        customerRtn: invoice.customerRtnSnapshot,
        totalCents: invoice.totalCents,
        isv15Cents: invoice.isv15Cents,
        isv18Cents: invoice.isv18Cents,
      },
      createdAt: issuedAt,
      actorUserId: actor.id,
      actorName: actor.name,
    });

    return invoice;
  });
}
