import { notFound } from "next/navigation";
import { InvoiceDetailView } from "@/components/invoices/invoice-detail-view";
import { getCreditableBalanceCents } from "@/domain/sar/credit-debit-notes";
import { sumMoney } from "@/domain/sar/money";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      lines: true,
      payments: true,
      creditNotes: {
        include: { lines: true },
        orderBy: { issuedAt: "desc" },
      },
      debitNotes: {
        include: { lines: true },
        orderBy: { issuedAt: "desc" },
      },
    },
  });

  if (!invoice) {
    notFound();
  }

  const existingCreditsTotal = sumMoney(
    invoice.creditNotes.filter((c) => c.status === "EMITIDA").map((c) => c.totalCents),
  );
  const creditableBalanceCents = getCreditableBalanceCents(
    invoice.totalCents,
    existingCreditsTotal,
  );

  return (
    <InvoiceDetailView
      invoice={{
        id: invoice.id,
        documentNumber: invoice.documentNumber,
        status: invoice.status as "EMITIDA" | "ANULADA",
        issuedAtIso: invoice.issuedAt.toISOString(),
        issueDateHonduras: invoice.issueDateHonduras,
        issuerRtn: invoice.issuerRtn,
        issuerLegalName: invoice.issuerLegalName,
        issuerTradeName: invoice.issuerTradeName,
        issuerHeadquartersAddress: invoice.issuerHeadquartersAddress,
        issuerEstablishmentCode: invoice.issuerEstablishmentCode,
        issuerEstablishmentAddress: invoice.issuerEstablishmentAddress,
        issuerEmissionPointCode: invoice.issuerEmissionPointCode,
        issuerPhone: invoice.issuerPhone,
        issuerEmail: invoice.issuerEmail,
        issuerModality: invoice.issuerModality,
        issuerPrinterName: invoice.issuerPrinterName,
        issuerPrinterRtn: invoice.issuerPrinterRtn,
        issuerPrinterCertificate: invoice.issuerPrinterCertificate,
        caiSnapshot: invoice.caiSnapshot,
        caiRangeStartFormatted: invoice.caiRangeStartFormatted,
        caiRangeEndFormatted: invoice.caiRangeEndFormatted,
        caiExpirationDate: invoice.caiExpirationDate,
        customerTypeSnapshot: invoice.customerTypeSnapshot,
        customerNameSnapshot: invoice.customerNameSnapshot,
        customerRtnSnapshot: invoice.customerRtnSnapshot,
        customerIdTypeSnapshot: invoice.customerIdTypeSnapshot,
        customerIdNumberSnapshot: invoice.customerIdNumberSnapshot,
        customerAddressSnapshot: invoice.customerAddressSnapshot,
        exemptPurchaseOrderNumber: invoice.exemptPurchaseOrderNumber,
        exoneratedRegistryCertificate: invoice.exoneratedRegistryCertificate,
        sagRegistryNumber: invoice.sagRegistryNumber,
        currency: invoice.currency,
        exchangeRate: invoice.exchangeRate,
        discountsAndRebatesCents: invoice.discountsAndRebatesCents,
        subtotalCents: invoice.subtotalCents,
        exoneratedAmountCents: invoice.exoneratedAmountCents,
        exemptAmountCents: invoice.exemptAmountCents,
        zeroRateAmountCents: invoice.zeroRateAmountCents,
        taxableBase15Cents: invoice.taxableBase15Cents,
        taxableBase18Cents: invoice.taxableBase18Cents,
        isv15Cents: invoice.isv15Cents,
        isv18Cents: invoice.isv18Cents,
        totalTaxCents: invoice.totalTaxCents,
        totalCents: invoice.totalCents,
        amountInWords: invoice.amountInWords,
        changeCents: invoice.changeCents,
        cancellationReason: invoice.cancellationReason,
        cancelledAtIso: invoice.cancelledAt?.toISOString() ?? null,
        isDemo: invoice.isDemo,
        lines: invoice.lines.map((l) => ({
          id: l.id,
          productId: l.productId,
          sku: l.sku,
          description: l.description,
          quantity: l.quantity,
          unitPriceCents: l.unitPriceCents,
          taxTreatment: l.taxTreatment as
            | "GRAVADO_15"
            | "GRAVADO_18"
            | "EXENTO"
            | "EXONERADO"
            | "TASA_CERO",
          priceIncludesIsv: l.priceIncludesIsv,
          lineDiscountCents: l.lineDiscountCents,
          netBaseCents: l.netBaseCents,
          lineIsvCents: l.lineIsvCents,
          lineTotalCents: l.lineTotalCents,
        })),
        payments: invoice.payments.map((p) => ({
          id: p.id,
          method: p.method,
          amountCents: p.amountCents,
          reference: p.reference,
        })),
        creditNotes: invoice.creditNotes.map((cn) => ({
          id: cn.id,
          documentNumber: cn.documentNumber,
          caiSnapshot: cn.caiSnapshot,
          issueDateHonduras: cn.issueDateHonduras,
          reason: cn.reason,
          receiverName: cn.receiverName,
          receiverId: cn.receiverId,
          restockInventory: cn.restockInventory,
          totalCents: cn.totalCents,
          amountInWords: cn.amountInWords,
          isv15Cents: cn.isv15Cents,
          isv18Cents: cn.isv18Cents,
        })),
        debitNotes: invoice.debitNotes.map((dn) => ({
          id: dn.id,
          documentNumber: dn.documentNumber,
          caiSnapshot: dn.caiSnapshot,
          issueDateHonduras: dn.issueDateHonduras,
          reason: dn.reason,
          totalCents: dn.totalCents,
          amountInWords: dn.amountInWords,
          isv15Cents: dn.isv15Cents,
          isv18Cents: dn.isv18Cents,
        })),
      }}
      creditableBalanceCents={creditableBalanceCents}
    />
  );
}
