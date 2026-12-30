"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Plus, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { createPurchaseAction } from "@/app/actions/fiscal-actions";
import { useDemoUser } from "@/components/layout/demo-user-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatHondurasDate } from "@/domain/sar/dates";
import { formatLempiras, lempirasToCents } from "@/domain/sar/money";

interface PurchaseRow {
  id: string;
  supplierRtn: string;
  supplierName: string;
  documentClass: "FA" | "OC";
  cai: string | null;
  documentNumber: string;
  dmcDocumentNumber: string;
  issueDate: string;
  accountingDate: string;
  oceNumber: string | null;
  resolutionNumber: string | null;
  exemptAmountCents: number;
  exoneratedAmountCents: number;
  taxableBase15Cents: number;
  taxableBase18Cents: number;
  isv15Cents: number;
  isv18Cents: number;
  totalCents: number;
}

function parseCentsOrZero(val: string): number {
  const t = val.trim();
  if (!t) return 0;
  return lempirasToCents(t);
}

export function PurchasesView({
  defaultDateIso,
  currentYear,
  currentMonth,
  purchases,
}: {
  defaultDateIso: string;
  currentYear: number;
  currentMonth: number;
  purchases: PurchaseRow[];
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [open, setOpen] = useState(false);
  const [docClass, setDocClass] = useState<"FA" | "OC">("FA");
  const [supplierRtn, setSupplierRtn] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [cai, setCai] = useState("");
  const [docNumber, setDocNumber] = useState("");
  const [issueDate, setIssueDate] = useState(defaultDateIso);
  const [accountingDate, setAccountingDate] = useState(defaultDateIso);
  const [base15, setBase15] = useState("");
  const [base18, setBase18] = useState("");
  const [exempt, setExempt] = useState("");
  const [exonerated, setExonerated] = useState("");
  const [oce, setOce] = useState("");
  const [resolution, setResolution] = useState("");
  const [isCreditPurchase, setIsCreditPurchase] = useState(false);
  const [dueDate, setDueDate] = useState(defaultDateIso);
  const [installmentCount, setInstallmentCount] = useState("1");
  const [installmentFrequency, setInstallmentFrequency] = useState<
    "MENSUAL" | "QUINCENAL" | "SEMANAL"
  >("MENSUAL");
  const [saving, setSaving] = useState(false);

  const handleCreate = async () => {
    let exemptCents = 0;
    let exoneratedCents = 0;
    let base15Cents = 0;
    let base18Cents = 0;
    try {
      exemptCents = parseCentsOrZero(exempt);
      exoneratedCents = parseCentsOrZero(exonerated);
      base15Cents = parseCentsOrZero(base15);
      base18Cents = parseCentsOrZero(base18);
    } catch {
      toast.error("Revise los importes ingresados.");
      return;
    }

    setSaving(true);
    const res = await createPurchaseAction({
      userId: activeUser.id,
      supplierRtn,
      supplierName,
      documentClass: docClass,
      cai: docClass === "FA" ? cai : null,
      documentNumber: docNumber,
      issueDate,
      accountingDate,
      oceNumber: oce.trim() || null,
      resolutionNumber: resolution.trim() || null,
      exemptAmountCents: exemptCents,
      exoneratedAmountCents: exoneratedCents,
      taxableBase15Cents: base15Cents,
      taxableBase18Cents: base18Cents,
      costAmountCents: exemptCents + exoneratedCents + base15Cents + base18Cents,
      expenseAmountCents: 0,
      nonDeductibleAmountCents: 0,
      isCreditPurchase,
      dueDate: isCreditPurchase ? dueDate : null,
      installmentCount: isCreditPurchase ? Number.parseInt(installmentCount || "1", 10) : 1,
      installmentFrequency,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(
      isCreditPurchase
        ? `Compra registrada (${formatLempiras(res.data.totalCents)}) y agregada a Cuentas por Pagar.`
        : `Compra registrada (${formatLempiras(res.data.totalCents)}).`,
    );
    setOpen(false);
    setSupplierRtn("");
    setSupplierName("");
    setCai("");
    setDocNumber("");
    setBase15("");
    setBase18("");
    setExempt("");
    setExonerated("");
    setIsCreditPurchase(false);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Compras y DMC</h1>
        </div>
        <div className="flex flex-wrap gap-2" data-tour="compras-actions">
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <a href={`/api/exports/dmc?year=${currentYear}&month=${currentMonth}`}>
              <Download className="h-4 w-4" />
              Exportar DMC mes actual (CSV)
            </a>
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            Registrar compra
          </Button>
        </div>
      </div>

      <Card data-tour="compras-table">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="h-5 w-5 text-primary" />
            Comprobantes registrados ({purchases.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Clase</TableHead>
                  <TableHead>Proveedor / RTN</TableHead>
                  <TableHead>Documento (Formato DMC)</TableHead>
                  <TableHead>CAI</TableHead>
                  <TableHead>Fechas (Emis. / Cont.)</TableHead>
                  <TableHead className="text-right">Bases 15/18</TableHead>
                  <TableHead className="text-right">ISV</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchases.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-xs">
                        {p.documentClass}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm font-medium">{p.supplierName}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{p.supplierRtn}</p>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      <p>{p.dmcDocumentNumber}</p>
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate font-mono text-[11px] text-muted-foreground">
                      {p.cai ?? "—"}
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatHondurasDate(p.issueDate)}
                      <br />
                      <span className="text-muted-foreground">
                        {formatHondurasDate(p.accountingDate)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(p.taxableBase15Cents + p.taxableBase18Cents)}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(p.isv15Cents + p.isv18Cents)}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatLempiras(p.totalCents)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Registrar compra</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Clase de documento (campo 600)</Label>
                <Select value={docClass} onValueChange={(v) => setDocClass(v as "FA" | "OC")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FA">FA-Factura</SelectItem>
                    <SelectItem value="OC">OC-Otros comprobantes de pago</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>RTN Proveedor (14 dígitos) *</Label>
                <Input
                  className="font-mono"
                  value={supplierRtn}
                  onChange={(e) => setSupplierRtn(e.target.value)}
                  placeholder="08019001223344"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Nombre o razón social del proveedor *</Label>
              <Input
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Distribuidora Comercial Demo, S.A."
              />
            </div>

            {docClass === "FA" && (
              <div className="space-y-1">
                <Label>CAI del proveedor (campo 7) *</Label>
                <Input
                  className="font-mono"
                  value={cai}
                  onChange={(e) => setCai(e.target.value)}
                  placeholder="19AB25-ED1000-1D76E0-632D08-14ACAF-9D"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>{docClass === "FA" ? "N.º Factura (16 díg.) *" : "N.º Comprobante *"}</Label>
                <Input
                  className="font-mono"
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  placeholder={docClass === "FA" ? "001-007-01-00000001" : "REC-2026-01"}
                />
              </div>
              <div className="space-y-1">
                <Label>Fecha emisión *</Label>
                <Input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Fecha contable *</Label>
                <Input
                  type="date"
                  value={accountingDate}
                  onChange={(e) => setAccountingDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Base 15 % (L)</Label>
                <Input value={base15} onChange={(e) => setBase15(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Base 18 % (L)</Label>
                <Input value={base18} onChange={(e) => setBase18(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Exento (L)</Label>
                <Input value={exempt} onChange={(e) => setExempt(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Exonerado (L)</Label>
                <Input
                  value={exonerated}
                  onChange={(e) => setExonerated(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">N.º OCE (opcional)</Label>
                <Input value={oce} onChange={(e) => setOce(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">N.º Resolución (opcional)</Label>
                <Input value={resolution} onChange={(e) => setResolution(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2 rounded-md border bg-muted/30 p-3">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="purchase-credit"
                  checked={isCreditPurchase}
                  onCheckedChange={(v) => setIsCreditPurchase(v === true)}
                />
                <Label htmlFor="purchase-credit" className="text-xs font-medium">
                  Compra al crédito (crear Cuenta por Pagar)
                </Label>
              </div>
              {isCreditPurchase && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="space-y-1">
                    <Label className="text-xs">1.ª cuota / Vence *</Label>
                    <Input
                      type="date"
                      className="h-8 bg-white text-xs"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">N.º Cuotas</Label>
                    <Input
                      type="number"
                      min={1}
                      max={120}
                      className="h-8 bg-white text-xs"
                      value={installmentCount}
                      onChange={(e) => setInstallmentCount(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Frecuencia</Label>
                    <Select
                      value={installmentFrequency}
                      onValueChange={(v) =>
                        setInstallmentFrequency(v as "MENSUAL" | "QUINCENAL" | "SEMANAL")
                      }
                    >
                      <SelectTrigger className="h-8 bg-white text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MENSUAL">Mensual</SelectItem>
                        <SelectItem value="QUINCENAL">Quincenal</SelectItem>
                        <SelectItem value="SEMANAL">Semanal</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCreate}>
              {saving ? "Guardando..." : "Registrar compra"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
