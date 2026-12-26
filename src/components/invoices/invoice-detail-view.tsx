"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  FileMinus2,
  FilePlus2,
  Printer,
  Receipt,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import {
  cancelInvoiceAction,
  emitCreditNoteAction,
  emitDebitNoteAction,
} from "@/app/actions/fiscal-actions";
import { useDemoUser } from "@/components/layout/demo-user-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { formatHondurasDate, formatHondurasDateTime } from "@/domain/sar/dates";
import { SAR_INVOICE_LABELS } from "@/domain/sar/labels";
import { formatLempiras, lempirasToCents } from "@/domain/sar/money";
import { TaxTreatment } from "@/domain/sar/tax";

interface InvoiceDetailProps {
  invoice: {
    id: string;
    documentNumber: string;
    status: "EMITIDA" | "ANULADA";
    issuedAtIso: string;
    issueDateHonduras: string;
    issuerRtn: string;
    issuerLegalName: string;
    issuerTradeName: string;
    issuerHeadquartersAddress: string;
    issuerEstablishmentCode: string;
    issuerEstablishmentAddress: string;
    issuerEmissionPointCode: string;
    issuerPhone: string;
    issuerEmail: string;
    issuerModality: string;
    issuerPrinterName: string | null;
    issuerPrinterRtn: string | null;
    issuerPrinterCertificate: string | null;
    caiSnapshot: string;
    caiRangeStartFormatted: string;
    caiRangeEndFormatted: string;
    caiExpirationDate: string;
    customerTypeSnapshot: string;
    customerNameSnapshot: string;
    customerRtnSnapshot: string | null;
    customerIdTypeSnapshot: string | null;
    customerIdNumberSnapshot: string | null;
    customerAddressSnapshot: string | null;
    exemptPurchaseOrderNumber: string | null;
    exoneratedRegistryCertificate: string | null;
    sagRegistryNumber: string | null;
    currency: string;
    exchangeRate: number | null;
    discountsAndRebatesCents: number;
    subtotalCents: number;
    exoneratedAmountCents: number;
    exemptAmountCents: number;
    zeroRateAmountCents: number;
    taxableBase15Cents: number;
    taxableBase18Cents: number;
    isv15Cents: number;
    isv18Cents: number;
    totalTaxCents: number;
    totalCents: number;
    amountInWords: string;
    changeCents: number;
    cancellationReason: string | null;
    cancelledAtIso: string | null;
    isDemo: boolean;
    lines: Array<{
      id: string;
      productId: string | null;
      sku: string | null;
      description: string;
      quantity: string;
      unitPriceCents: number;
      taxTreatment: TaxTreatment;
      priceIncludesIsv: boolean;
      lineDiscountCents: number;
      netBaseCents: number;
      lineIsvCents: number;
      lineTotalCents: number;
    }>;
    payments: Array<{
      id: string;
      method: string;
      amountCents: number;
      reference: string | null;
    }>;
    creditNotes: Array<{
      id: string;
      documentNumber: string;
      caiSnapshot: string;
      issueDateHonduras: string;
      reason: string;
      receiverName: string | null;
      receiverId: string | null;
      restockInventory: boolean;
      totalCents: number;
      amountInWords: string;
      isv15Cents: number;
      isv18Cents: number;
    }>;
    debitNotes: Array<{
      id: string;
      documentNumber: string;
      caiSnapshot: string;
      issueDateHonduras: string;
      reason: string;
      totalCents: number;
      amountInWords: string;
      isv15Cents: number;
      isv18Cents: number;
    }>;
  };
  creditableBalanceCents: number;
}

export function InvoiceDetailView({ invoice, creditableBalanceCents }: InvoiceDetailProps) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [printFormat, setPrintFormat] = useState<"LETTER" | "TICKET80">("LETTER");
  const [copyMode, setCopyMode] = useState<"ORIGINAL" | "COPIA">("ORIGINAL");

  // Diálogo de anulación
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState(false);

  // Diálogo Nota de Crédito (07)
  const [cnOpen, setCnOpen] = useState(false);
  const [cnReason, setCnReason] = useState("");
  const [cnReceiverName, setCnReceiverName] = useState("");
  const [cnReceiverId, setCnReceiverId] = useState("");
  const [cnRestock, setCnRestock] = useState(true);
  const [cnDesc, setCnDesc] = useState(
    invoice.lines[0] ? `Devolución / ajuste: ${invoice.lines[0].description}` : "Ajuste comercial",
  );
  const [cnAmountStr, setCnAmountStr] = useState(
    creditableBalanceCents > 0 ? (Math.min(creditableBalanceCents, invoice.lines[0]?.netBaseCents ?? creditableBalanceCents) / 100).toFixed(2) : "0.00",
  );
  const [cnTreatment, setCnTreatment] = useState<TaxTreatment>(
    invoice.lines[0]?.taxTreatment ?? "GRAVADO_15",
  );
  const [cnProductId, setCnProductId] = useState<string>(invoice.lines[0]?.productId ?? "NONE");
  const [cnQty, setCnQty] = useState("1");

  // Diálogo Nota de Débito (08)
  const [dnOpen, setDnOpen] = useState(false);
  const [dnReason, setDnReason] = useState("");
  const [dnDesc, setDnDesc] = useState("Cargo adicional por ajuste de flete o diferencia de precio");
  const [dnAmountStr, setDnAmountStr] = useState("150.00");
  const [dnTreatment, setDnTreatment] = useState<TaxTreatment>("GRAVADO_15");

  const handleCancel = async () => {
    setBusy(true);
    const res = await cancelInvoiceAction({
      invoiceId: invoice.id,
      userId: activeUser.id,
      reason: cancelReason,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setCancelOpen(false);
    toast.success(`Factura ${res.data.documentNumber} anulada (correlativo preservado).`);
    router.refresh();
  };

  const handleEmitCreditNote = async () => {
    let unitCents = 0;
    try {
      unitCents = lempirasToCents(cnAmountStr);
    } catch {
      toast.error("Monto inválido para la nota de crédito.");
      return;
    }

    setBusy(true);
    const res = await emitCreditNoteAction({
      originInvoiceId: invoice.id,
      userId: activeUser.id,
      reason: cnReason,
      receiverName: cnReceiverName.trim() || null,
      receiverId: cnReceiverId.trim() || null,
      restockInventory: cnRestock,
      lines: [
        {
          productId: cnProductId !== "NONE" ? cnProductId : null,
          description: cnDesc,
          quantity: cnQty || "1",
          unitPriceCents: unitCents,
          taxTreatment: cnTreatment,
          priceIncludesIsv: false,
        },
      ],
    });
    setBusy(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setCnOpen(false);
    toast.success(`Nota de Crédito ${res.data.documentNumber} emitida.`);
    router.refresh();
  };

  const handleEmitDebitNote = async () => {
    let unitCents = 0;
    try {
      unitCents = lempirasToCents(dnAmountStr);
    } catch {
      toast.error("Monto inválido para la nota de débito.");
      return;
    }

    setBusy(true);
    const res = await emitDebitNoteAction({
      originInvoiceId: invoice.id,
      userId: activeUser.id,
      reason: dnReason,
      lines: [
        {
          description: dnDesc,
          quantity: "1",
          unitPriceCents: unitCents,
          taxTreatment: dnTreatment,
          priceIncludesIsv: false,
        },
      ],
    });
    setBusy(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setDnOpen(false);
    toast.success(`Nota de Débito ${res.data.documentNumber} emitida.`);
    router.refresh();
  };

  const canModify = invoice.status === "EMITIDA";
  const copyLegend =
    copyMode === "ORIGINAL" ? SAR_INVOICE_LABELS.copies.original : SAR_INVOICE_LABELS.copies.copy;

  return (
    <div className="space-y-6">
      {/* Barra de controles (no se imprime) */}
      <div className="no-print flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href="/facturas">
              <ArrowLeft className="h-4 w-4" />
              Volver
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-xl font-bold">{invoice.documentNumber}</h1>
              <Badge variant={invoice.status === "ANULADA" ? "destructive" : "secondary"}>
                {invoice.status}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Emitida el {formatHondurasDateTime(new Date(invoice.issuedAtIso))} · Saldo acreditable:{" "}
              <span className="font-semibold text-foreground">
                {formatLempiras(creditableBalanceCents)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-2" data-tour="invoice-print-controls">
            <div className="flex rounded-md border bg-card p-0.5">
              <Button
                size="sm"
                variant={printFormat === "LETTER" ? "secondary" : "ghost"}
                className="h-7 gap-1 text-xs"
                onClick={() => setPrintFormat("LETTER")}
              >
                <FileText className="h-3.5 w-3.5" />
                Carta
              </Button>
              <Button
                size="sm"
                variant={printFormat === "TICKET80" ? "secondary" : "ghost"}
                className="h-7 gap-1 text-xs"
                onClick={() => setPrintFormat("TICKET80")}
              >
                <Receipt className="h-3.5 w-3.5" />
                Ticket 80 mm
              </Button>
            </div>

            <Select
              value={copyMode}
              onValueChange={(v) => setCopyMode(v as "ORIGINAL" | "COPIA")}
            >
              <SelectTrigger className="h-8 w-48 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ORIGINAL">{SAR_INVOICE_LABELS.copies.original}</SelectItem>
                <SelectItem value="COPIA">{SAR_INVOICE_LABELS.copies.copy}</SelectItem>
              </SelectContent>
            </Select>

            <Button size="sm" className="gap-1.5" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Imprimir / PDF
            </Button>
          </div>

          {canModify && (
            <div className="flex flex-wrap items-center gap-2" data-tour="invoice-actions">
              {creditableBalanceCents > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setCnOpen(true)}
                >
                  <FileMinus2 className="h-4 w-4" />
                  Nota Crédito (07)
                </Button>
              )}

              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => setDnOpen(true)}
              >
                <FilePlus2 className="h-4 w-4" />
                Nota Débito (08)
              </Button>

              {invoice.creditNotes.length === 0 && invoice.debitNotes.length === 0 && (
                <Button
                  size="sm"
                  variant="destructive"
                  className="gap-1.5"
                  onClick={() => setCancelOpen(true)}
                >
                  <Ban className="h-4 w-4" />
                  Anular
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {invoice.status === "ANULADA" && (
        <Alert variant="destructive" className="no-print">
          <Ban className="h-4 w-4" />
          <AlertTitle>Documento anulado (art. 41, Acuerdo 481-2017)</AlertTitle>
          <AlertDescription className="text-xs">
            Motivo: <strong>{invoice.cancellationReason}</strong>. El correlativo{" "}
            <span className="font-mono">{invoice.documentNumber}</span> se conserva sin reutilizar
            y el documento no suma a las ventas ni al débito fiscal.
          </AlertDescription>
        </Alert>
      )}

      {/* Documento fiscal imprimible (Carta o Ticket 80mm) */}
      <div
        data-tour="invoice-document"
        className={
          printFormat === "LETTER"
            ? "print-letter relative mx-auto max-w-4xl rounded-xl border bg-white p-8 text-slate-900 shadow-sm"
            : "print-ticket-80mm relative mx-auto w-[80mm] rounded-lg border bg-white p-4 font-mono text-[11px] text-slate-900 shadow-sm"
        }
      >
        {/* Marca de agua ANULADA */}
        {invoice.status === "ANULADA" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
            <span className="-rotate-45 select-none border-8 border-red-600/40 px-8 py-2 text-5xl font-black tracking-widest text-red-600/30 uppercase">
              {SAR_INVOICE_LABELS.cancelledWatermark}
            </span>
          </div>
        )}

        {/* Leyenda DEMO */}
        {invoice.isDemo && (
          <div className="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-1 text-center text-[11px] font-bold tracking-wide text-amber-900 uppercase">
            {SAR_INVOICE_LABELS.demoDisclaimer}
          </div>
        )}

        {printFormat === "LETTER" ? (
          /* ================= VISTA CARTA ================= */
          <div className="space-y-6">
            <div className="flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row">
              <div className="space-y-1">
                <h2 className="text-xl font-bold uppercase tracking-tight">
                  {invoice.issuerTradeName}
                </h2>
                <p className="text-sm font-semibold text-slate-700">{invoice.issuerLegalName}</p>
                <p className="font-mono text-xs">
                  <strong>RTN:</strong> {invoice.issuerRtn}
                </p>
                <p className="text-xs text-slate-600">
                  <strong>Casa Matriz:</strong> {invoice.issuerHeadquartersAddress}
                </p>
                {invoice.issuerEstablishmentAddress !== invoice.issuerHeadquartersAddress && (
                  <p className="text-xs text-slate-600">
                    <strong>Establecimiento ({invoice.issuerEstablishmentCode}):</strong>{" "}
                    {invoice.issuerEstablishmentAddress}
                  </p>
                )}
                <p className="text-xs text-slate-600">
                  <strong>Tel:</strong> {invoice.issuerPhone} · <strong>Correo:</strong>{" "}
                  {invoice.issuerEmail}
                </p>
              </div>

              <div className="min-w-[270px] rounded-lg border bg-slate-50 p-3.5 text-xs">
                <p className="text-center text-base font-black tracking-wider text-primary">
                  {SAR_INVOICE_LABELS.documentTitles["01"]}
                </p>
                <p className="mt-1 text-center font-mono text-sm font-bold">
                  N.º {invoice.documentNumber}
                </p>
                <Separator className="my-2" />
                <div className="space-y-1">
                  <p className="break-all font-mono text-[11px]">
                    <strong>CAI:</strong> {invoice.caiSnapshot}
                  </p>
                  <p className="font-mono text-[11px]">
                    <strong>Rango autorizado:</strong>
                    <br />
                    {invoice.caiRangeStartFormatted} al {invoice.caiRangeEndFormatted}
                  </p>
                  <p>
                    <strong>Fecha límite de emisión:</strong>{" "}
                    {formatHondurasDate(invoice.caiExpirationDate)}
                  </p>
                  <p>
                    <strong>Fecha de emisión:</strong>{" "}
                    {formatHondurasDate(invoice.issueDateHonduras)}
                  </p>
                </div>
              </div>
            </div>

            {/* Datos del cliente y exoneración */}
            <div className="grid gap-3 rounded-lg border p-4 text-xs sm:grid-cols-2">
              <div className="space-y-1">
                <p>
                  <strong>Cliente:</strong> {invoice.customerNameSnapshot}
                </p>
                <p>
                  <strong>RTN / Identificación:</strong>{" "}
                  <span className="font-mono">
                    {invoice.customerRtnSnapshot
                      ? invoice.customerRtnSnapshot
                      : invoice.customerIdNumberSnapshot
                        ? `${invoice.customerIdTypeSnapshot ?? "ID"} ${invoice.customerIdNumberSnapshot}`
                        : "N/A (Consumidor Final)"}
                  </span>
                </p>
                {invoice.customerAddressSnapshot && (
                  <p>
                    <strong>Dirección:</strong> {invoice.customerAddressSnapshot}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <p>
                  <strong>{SAR_INVOICE_LABELS.exoneration.exemptPurchaseOrder}:</strong>{" "}
                  {invoice.exemptPurchaseOrderNumber ?? "N/A"}
                </p>
                <p>
                  <strong>{SAR_INVOICE_LABELS.exoneration.exoneratedCertificate}:</strong>{" "}
                  {invoice.exoneratedRegistryCertificate ?? "N/A"}
                </p>
                <p>
                  <strong>{SAR_INVOICE_LABELS.exoneration.sagRegistry}:</strong>{" "}
                  {invoice.sagRegistryNumber ?? "N/A"}
                </p>
                {invoice.currency !== "HNL" && invoice.exchangeRate && (
                  <p>
                    <strong>Moneda / Tasa de cambio:</strong> {invoice.currency} (L{" "}
                    {invoice.exchangeRate.toFixed(4)})
                  </p>
                )}
              </div>
            </div>

            {/* Tabla de líneas */}
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-y bg-slate-100 text-left">
                  <th className="p-2">Cant.</th>
                  <th className="p-2">Descripción detallada</th>
                  <th className="p-2">Tratamiento</th>
                  <th className="p-2 text-right">Valor unitario</th>
                  <th className="p-2 text-right">Descuento</th>
                  <th className="p-2 text-right">Importe neto</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line) => (
                  <tr key={line.id} className="border-b">
                    <td className="p-2 tabular-nums">{line.quantity}</td>
                    <td className="p-2 font-medium">{line.description}</td>
                    <td className="p-2 text-[11px] text-slate-600">{line.taxTreatment}</td>
                    <td className="p-2 text-right tabular-nums">
                      {formatLempiras(line.unitPriceCents)}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {formatLempiras(line.lineDiscountCents)}
                    </td>
                    <td className="p-2 text-right font-semibold tabular-nums">
                      {formatLempiras(line.netBaseCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Desglose legal de totales y total en letras */}
            <div className="grid gap-6 sm:grid-cols-12">
              <div className="space-y-3 sm:col-span-7">
                <div className="rounded-lg border bg-slate-50 p-3 text-xs">
                  <p className="font-semibold uppercase text-slate-600">
                    {SAR_INVOICE_LABELS.totals.totalInWords} (Lempira / L):
                  </p>
                  <p className="mt-1 font-bold text-slate-900">{invoice.amountInWords}</p>
                </div>

                <div className="space-y-1 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">Forma(s) de pago:</p>
                  {invoice.payments.map((p) => (
                    <p key={p.id}>
                      • {p.method}: {formatLempiras(p.amountCents)}
                      {p.reference ? ` (Ref: ${p.reference})` : ""}
                    </p>
                  ))}
                  {invoice.changeCents > 0 && (
                    <p>• Cambio entregado (efectivo): {formatLempiras(invoice.changeCents)}</p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 text-xs tabular-nums sm:col-span-5">
                <div className="flex justify-between">
                  <span>{SAR_INVOICE_LABELS.totals.discountsAndRebates}:</span>
                  <span>{formatLempiras(invoice.discountsAndRebatesCents)}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span>{SAR_INVOICE_LABELS.totals.subtotal}:</span>
                  <span>{formatLempiras(invoice.subtotalCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{SAR_INVOICE_LABELS.totals.exoneratedAmount}:</span>
                  <span>{formatLempiras(invoice.exoneratedAmountCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{SAR_INVOICE_LABELS.totals.exemptAmount}:</span>
                  <span>{formatLempiras(invoice.exemptAmountCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{SAR_INVOICE_LABELS.totals.zeroRateAmount}:</span>
                  <span>{formatLempiras(invoice.zeroRateAmountCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{SAR_INVOICE_LABELS.totals.taxableBase15}:</span>
                  <span>{formatLempiras(invoice.taxableBase15Cents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{SAR_INVOICE_LABELS.totals.taxableBase18}:</span>
                  <span>{formatLempiras(invoice.taxableBase18Cents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{SAR_INVOICE_LABELS.totals.isv15}:</span>
                  <span>{formatLempiras(invoice.isv15Cents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{SAR_INVOICE_LABELS.totals.isv18}:</span>
                  <span>{formatLempiras(invoice.isv18Cents)}</span>
                </div>
                <Separator className="my-2" />
                <div className="flex justify-between text-base font-black">
                  <span>{SAR_INVOICE_LABELS.totals.totalToPay}:</span>
                  <span>{formatLempiras(invoice.totalCents)}</span>
                </div>
              </div>
            </div>

            {/* Pie de factura: destino de ejemplares + imprenta si aplica */}
            <div className="border-t pt-4 text-center text-[11px] text-slate-600">
              <p className="font-bold text-slate-900">{copyLegend}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                La factura es beneficio de todos, ¡exíjala! · Destino de ejemplares aplica bajo
                régimen CAI (no aplica a emisión electrónica ni Oficina Virtual según Acuerdo
                739-2026).
              </p>
              {invoice.issuerModality === "IMPRENTA" && invoice.issuerPrinterName && (
                <p className="mt-2 font-mono text-[10px]">
                  Imprenta: {invoice.issuerPrinterName} · RTN: {invoice.issuerPrinterRtn} · Cert.
                  RFI: {invoice.issuerPrinterCertificate}
                </p>
              )}
            </div>
          </div>
        ) : (
          /* ================= VISTA TICKET 80 MM ================= */
          <div className="space-y-2">
            <div className="border-b border-dashed pb-2 text-center">
              <p className="text-xs font-bold uppercase">{invoice.issuerTradeName}</p>
              <p>{invoice.issuerLegalName}</p>
              <p>RTN: {invoice.issuerRtn}</p>
              <p>{invoice.issuerHeadquartersAddress}</p>
              <p>
                Tel: {invoice.issuerPhone} | {invoice.issuerEmail}
              </p>
            </div>

            <div className="border-b border-dashed pb-2">
              <p className="text-center font-bold">FACTURA N.º {invoice.documentNumber}</p>
              <p className="break-all">CAI: {invoice.caiSnapshot}</p>
              <p>
                Rango: {invoice.caiRangeStartFormatted} al {invoice.caiRangeEndFormatted}
              </p>
              <p>Fecha límite: {formatHondurasDate(invoice.caiExpirationDate)}</p>
              <p>Emisión: {formatHondurasDate(invoice.issueDateHonduras)}</p>
            </div>

            <div className="border-b border-dashed pb-2">
              <p>Cliente: {invoice.customerNameSnapshot}</p>
              <p>
                RTN/ID:{" "}
                {invoice.customerRtnSnapshot ??
                  (invoice.customerIdNumberSnapshot
                    ? `${invoice.customerIdTypeSnapshot ?? ""} ${invoice.customerIdNumberSnapshot}`
                    : "CONSUMIDOR FINAL")}
              </p>
              <p>N.º OCE: {invoice.exemptPurchaseOrderNumber ?? "N/A"}</p>
              <p>Const. Exon.: {invoice.exoneratedRegistryCertificate ?? "N/A"}</p>
              <p>Reg. SAG: {invoice.sagRegistryNumber ?? "N/A"}</p>
            </div>

            <div className="border-b border-dashed pb-2">
              {invoice.lines.map((l) => (
                <div key={l.id} className="mb-1">
                  <p className="font-semibold">{l.description}</p>
                  <div className="flex justify-between">
                    <span>
                      {l.quantity} x {formatLempiras(l.unitPriceCents)}
                    </span>
                    <span>{formatLempiras(l.netBaseCents)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-0.5 border-b border-dashed pb-2 tabular-nums">
              <div className="flex justify-between">
                <span>Desc/Rebajas:</span>
                <span>{formatLempiras(invoice.discountsAndRebatesCents)}</span>
              </div>
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span>{formatLempiras(invoice.subtotalCents)}</span>
              </div>
              <div className="flex justify-between">
                <span>Exonerado:</span>
                <span>{formatLempiras(invoice.exoneratedAmountCents)}</span>
              </div>
              <div className="flex justify-between">
                <span>Exento:</span>
                <span>{formatLempiras(invoice.exemptAmountCents)}</span>
              </div>
              <div className="flex justify-between">
                <span>Gravado 15%:</span>
                <span>{formatLempiras(invoice.taxableBase15Cents)}</span>
              </div>
              <div className="flex justify-between">
                <span>Gravado 18%:</span>
                <span>{formatLempiras(invoice.taxableBase18Cents)}</span>
              </div>
              <div className="flex justify-between">
                <span>ISV 15%:</span>
                <span>{formatLempiras(invoice.isv15Cents)}</span>
              </div>
              <div className="flex justify-between">
                <span>ISV 18%:</span>
                <span>{formatLempiras(invoice.isv18Cents)}</span>
              </div>
              <div className="flex justify-between pt-1 text-xs font-bold">
                <span>TOTAL A PAGAR:</span>
                <span>{formatLempiras(invoice.totalCents)}</span>
              </div>
            </div>

            <div className="pt-1 text-center text-[10px]">
              <p className="font-semibold">SON: {invoice.amountInWords}</p>
              <p className="mt-1 font-bold">{copyLegend}</p>
            </div>
          </div>
        )}
      </div>

      {/* Notas de crédito y débito vinculadas (no-print) */}
      {(invoice.creditNotes.length > 0 || invoice.debitNotes.length > 0) && (
        <div className="no-print mx-auto grid max-w-4xl gap-4 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Notas de Crédito vinculadas (07)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {invoice.creditNotes.length === 0 ? (
                <p className="text-muted-foreground">Sin notas de crédito.</p>
              ) : (
                invoice.creditNotes.map((cn) => (
                  <div key={cn.id} className="rounded-md border p-2.5">
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono">{cn.documentNumber}</span>
                      <span className="text-amber-800">-{formatLempiras(cn.totalCents)}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      Fecha: {formatHondurasDate(cn.issueDateHonduras)} · CAI: {cn.caiSnapshot}
                    </p>
                    <p className="mt-0.5">Motivo: {cn.reason}</p>
                    {cn.receiverName && (
                      <p className="text-muted-foreground">
                        Recibido por: {cn.receiverName} ({cn.receiverId ?? "s/ID"})
                      </p>
                    )}
                    <p className="mt-0.5 font-medium">{cn.amountInWords}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Notas de Débito vinculadas (08)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {invoice.debitNotes.length === 0 ? (
                <p className="text-muted-foreground">Sin notas de débito.</p>
              ) : (
                invoice.debitNotes.map((dn) => (
                  <div key={dn.id} className="rounded-md border p-2.5">
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono">{dn.documentNumber}</span>
                      <span className="text-blue-800">+{formatLempiras(dn.totalCents)}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      Fecha: {formatHondurasDate(dn.issueDateHonduras)} · CAI: {dn.caiSnapshot}
                    </p>
                    <p className="mt-0.5">Motivo: {dn.reason}</p>
                    <p className="mt-0.5 font-medium">{dn.amountInWords}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* AlertDialog Anular Factura */}
      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Anular la factura {invoice.documentNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              Conforme al art. 41 del Acuerdo 481-2017, el documento se marcará como{" "}
              <strong>ANULADA</strong>, no se borrará y su correlativo no volverá a utilizarse.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5 py-2">
            <Label htmlFor="cancel-reason">Motivo de anulación *</Label>
            <Textarea
              id="cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ej. Error en RTN del cliente o precio unitario antes de entrega..."
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy || cancelReason.trim().length < 3}
              onClick={(e) => {
                e.preventDefault();
                void handleCancel();
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {busy ? "Anulando..." : "Confirmar anulación"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog Nota de Crédito (07) */}
      <Dialog open={cnOpen} onOpenChange={setCnOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Emitir Nota de Crédito (07)</DialogTitle>
            <DialogDescription>
              Factura {invoice.documentNumber} · Saldo acreditable:{" "}
              <strong>{formatLempiras(creditableBalanceCents)}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Motivo de la nota (art. 26) *</Label>
              <Input
                value={cnReason}
                onChange={(e) => setCnReason(e.target.value)}
                placeholder="Ej. Devolución parcial de mercadería o descuento posterior"
              />
            </div>
            <div className="space-y-1">
              <Label>Descripción del ajuste *</Label>
              <Input value={cnDesc} onChange={(e) => setCnDesc(e.target.value)} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Cantidad</Label>
                <Input value={cnQty} onChange={(e) => setCnQty(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Valor unitario base (L)</Label>
                <Input value={cnAmountStr} onChange={(e) => setCnAmountStr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Tratamiento</Label>
                <Select
                  value={cnTreatment}
                  onValueChange={(v) => setCnTreatment(v as TaxTreatment)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GRAVADO_15">Gravado 15 %</SelectItem>
                    <SelectItem value="GRAVADO_18">Gravado 18 %</SelectItem>
                    <SelectItem value="EXENTO">Exento</SelectItem>
                    <SelectItem value="EXONERADO">Exonerado</SelectItem>
                    <SelectItem value="TASA_CERO">Tasa Cero</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Nombre de quien recibe (art. 26)</Label>
                <Input
                  value={cnReceiverName}
                  onChange={(e) => setCnReceiverName(e.target.value)}
                  placeholder="Nombre completo"
                />
              </div>
              <div className="space-y-1">
                <Label>Identificación de quien recibe</Label>
                <Input
                  value={cnReceiverId}
                  onChange={(e) => setCnReceiverId(e.target.value)}
                  placeholder="DNI / RTN"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="cn-restock"
                checked={cnRestock}
                onCheckedChange={(v) => setCnRestock(v === true)}
              />
              <Label htmlFor="cn-restock" className="text-xs font-normal">
                Reingresar producto devuelto al inventario
              </Label>
            </div>
            {cnRestock && invoice.lines.some((l) => l.productId) && (
              <div className="space-y-1">
                <Label className="text-xs">Producto a reingresar</Label>
                <Select value={cnProductId} onValueChange={setCnProductId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Ninguno (solo ajuste monetario)</SelectItem>
                    {invoice.lines
                      .filter((l) => l.productId)
                      .map((l) => (
                        <SelectItem key={l.id} value={l.productId!}>
                          {l.description}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCnOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={handleEmitCreditNote}>
              {busy ? "Emitiendo..." : "Emitir Nota de Crédito"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Nota de Débito (08) */}
      <Dialog open={dnOpen} onOpenChange={setDnOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Emitir Nota de Débito (08)</DialogTitle>
            <DialogDescription>Factura {invoice.documentNumber}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Motivo de la nota de débito *</Label>
              <Input
                value={dnReason}
                onChange={(e) => setDnReason(e.target.value)}
                placeholder="Ej. Cargo adicional por entrega urgente o ajuste de precio"
              />
            </div>
            <div className="space-y-1">
              <Label>Descripción del cargo *</Label>
              <Input value={dnDesc} onChange={(e) => setDnDesc(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Base del cargo (L)</Label>
                <Input value={dnAmountStr} onChange={(e) => setDnAmountStr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Tratamiento fiscal</Label>
                <Select
                  value={dnTreatment}
                  onValueChange={(v) => setDnTreatment(v as TaxTreatment)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GRAVADO_15">Gravado 15 %</SelectItem>
                    <SelectItem value="GRAVADO_18">Gravado 18 %</SelectItem>
                    <SelectItem value="EXENTO">Exento</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDnOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={handleEmitDebitNote}>
              {busy ? "Emitiendo..." : "Emitir Nota de Débito"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
