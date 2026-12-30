"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { DollarSign, History, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import {
  createPayableAction,
  recordPayablePaymentAction,
} from "@/app/actions/fiscal-actions";
import { useDemoUser } from "@/components/layout/demo-user-context";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  PayablePaymentMethod,
  PayablesSummary,
  PayableStatus,
} from "@/domain/sales/payables";
import { formatHondurasDate, formatHondurasDateTime } from "@/domain/sar/dates";
import { formatLempiras, lempirasToCents } from "@/domain/sar/money";

interface PayablePaymentItem {
  id: string;
  amountCents: number;
  method: string;
  reference: string | null;
  notes: string | null;
  paidAtIso: string;
  userName: string;
}

interface PayableRow {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierRtn: string;
  supplierPhone: string | null;
  documentReference: string;
  description: string | null;
  purchaseClass: string | null;
  issueDate: string;
  dueDate: string;
  originalAmountCents: number;
  paidAmountCents: number;
  balanceCents: number;
  status: PayableStatus;
  daysOverdue: number;
  daysUntilDue: number;
  notes: string | null;
  payments: PayablePaymentItem[];
}

interface SupplierOption {
  id: string;
  rtn: string;
  name: string;
  phone: string | null;
}

const NEW_SUPPLIER_VALUE = "__NEW__";

function defaultDueDatePlusDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map((v) => Number.parseInt(v, 10));
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function PayablesView({
  defaultDateIso,
  rows,
  summary,
  suppliers,
  openCashSessionId,
}: {
  defaultDateIso: string;
  rows: PayableRow[];
  summary: PayablesSummary;
  suppliers: SupplierOption[];
  openCashSessionId: string | null;
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"TODOS" | PayableStatus>("TODOS");

  // Modal nueva cuenta por pagar
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    suppliers[0]?.id ?? NEW_SUPPLIER_VALUE,
  );
  const [newSupplierRtn, setNewSupplierRtn] = useState("");
  const [newSupplierName, setNewSupplierName] = useState("");
  const [newSupplierPhone, setNewSupplierPhone] = useState("");
  const [documentReference, setDocumentReference] = useState("");
  const [description, setDescription] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [issueDate, setIssueDate] = useState(defaultDateIso);
  const [dueDate, setDueDate] = useState(() => defaultDueDatePlusDays(defaultDateIso, 30));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Modal registrar pago
  const [payTarget, setPayTarget] = useState<PayableRow | null>(null);
  const [payAmountStr, setPayAmountStr] = useState("");
  const [payMethod, setPayMethod] = useState<PayablePaymentMethod>("TRANSFERENCIA");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [deductCash, setDeductCash] = useState(true);

  // Modal historial de pagos
  const [historyTarget, setHistoryTarget] = useState<PayableRow | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== "TODOS" && row.status !== statusFilter) return false;
      if (q.length > 0) {
        const hay =
          `${row.supplierName} ${row.supplierRtn} ${row.documentReference} ${row.description ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, statusFilter]);

  const openPayModal = (row: PayableRow) => {
    setPayTarget(row);
    setPayAmountStr((row.balanceCents / 100).toFixed(2));
    setPayMethod("TRANSFERENCIA");
    setPayReference("");
    setPayNotes("");
    setDeductCash(Boolean(openCashSessionId));
  };

  const handleCreatePayable = async () => {
    let originalAmountCents = 0;
    try {
      originalAmountCents = lempirasToCents(amountStr);
    } catch {
      toast.error("Monto inválido.");
      return;
    }

    const isNewSupplier = selectedSupplierId === NEW_SUPPLIER_VALUE;
    setSaving(true);
    const res = await createPayableAction({
      userId: activeUser.id,
      supplierId: isNewSupplier ? null : selectedSupplierId,
      supplierRtn: isNewSupplier ? newSupplierRtn : null,
      supplierName: isNewSupplier ? newSupplierName : null,
      supplierPhone: isNewSupplier ? newSupplierPhone : null,
      documentReference,
      description: description.trim() || null,
      originalAmountCents,
      issueDate,
      dueDate,
      notes: notes.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Cuenta por pagar registrada.");
    setCreateOpen(false);
    setDocumentReference("");
    setDescription("");
    setAmountStr("");
    setNotes("");
    setNewSupplierRtn("");
    setNewSupplierName("");
    setNewSupplierPhone("");
    router.refresh();
  };

  const handleRecordPayment = async () => {
    if (!payTarget) return;
    let payAmountCents = 0;
    try {
      payAmountCents = lempirasToCents(payAmountStr);
    } catch {
      toast.error("Monto de pago inválido.");
      return;
    }

    setSaving(true);
    const res = await recordPayablePaymentAction({
      payableId: payTarget.id,
      userId: activeUser.id,
      cashSessionId: payMethod === "EFECTIVO" && deductCash ? openCashSessionId : null,
      amountCents: payAmountCents,
      method: payMethod,
      reference: payReference.trim() || null,
      notes: payNotes.trim() || null,
      deductFromCashSession: payMethod === "EFECTIVO" && deductCash,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Pago a proveedor registrado.");
    setPayTarget(null);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cuentas por Pagar</h1>
        </div>
        <Button size="sm" className="gap-1.5" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Nueva cuenta por pagar
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="cxp-kpis">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Saldo total por pagar
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums">
            {formatLempiras(summary.totalBalanceCents)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Saldo vencido
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-red-700">
              {formatLempiras(summary.overdueBalanceCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {summary.overdueCount} cuenta(s) en mora
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Por vencer (7 días)
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-amber-700">
            {formatLempiras(summary.dueSoonBalanceCents)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Cuentas activas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{summary.activeCount}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {summary.paidCount} pagada(s)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabla principal */}
      <Card data-tour="cxp-table">
        <CardHeader className="pb-3" data-tour="cxp-actions">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">
              Obligaciones con proveedores ({filtered.length})
            </CardTitle>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar proveedor, RTN o documento..."
                  className="h-9 pl-9 text-xs"
                />
              </div>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as "TODOS" | PayableStatus)}
              >
                <SelectTrigger className="h-9 w-full text-xs sm:w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos los estados</SelectItem>
                  <SelectItem value="VENCIDA">Vencidas</SelectItem>
                  <SelectItem value="PENDIENTE">Pendientes</SelectItem>
                  <SelectItem value="PARCIAL">Parciales</SelectItem>
                  <SelectItem value="PAGADA">Pagadas</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Proveedor</TableHead>
                  <TableHead>Documento</TableHead>
                  <TableHead>Vencimiento</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Original</TableHead>
                  <TableHead className="text-right">Pagado</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                      No hay cuentas por pagar con los filtros seleccionados.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <p className="text-sm font-medium">{row.supplierName}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          RTN: {row.supplierRtn}
                        </p>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          {row.purchaseClass && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {row.purchaseClass}
                            </Badge>
                          )}
                          <span className="font-mono text-xs">{row.documentReference}</span>
                        </div>
                        {row.description && (
                          <p className="max-w-xs truncate text-[11px] text-muted-foreground">
                            {row.description}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <p>{formatHondurasDate(row.dueDate)}</p>
                        {row.daysOverdue > 0 && (
                          <p className="font-medium text-red-700">+{row.daysOverdue} día(s) mora</p>
                        )}
                        {row.status !== "PAGADA" &&
                          row.daysOverdue === 0 &&
                          row.daysUntilDue <= 7 && (
                            <p className="font-medium text-amber-700">
                              {row.daysUntilDue === 0
                                ? "Vence hoy"
                                : `En ${row.daysUntilDue} día(s)`}
                            </p>
                          )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            row.status === "PAGADA"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : row.status === "VENCIDA"
                                ? "border-red-300 bg-red-50 text-red-800"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                          }
                        >
                          {row.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {formatLempiras(row.originalAmountCents)}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {formatLempiras(row.paidAmountCents)}
                      </TableCell>
                      <TableCell className="text-right text-sm font-bold tabular-nums">
                        {formatLempiras(row.balanceCents)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          {row.balanceCents > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1 text-xs"
                              onClick={() => openPayModal(row)}
                            >
                              <DollarSign className="h-3.5 w-3.5" />
                              Pagar
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="gap-1 text-xs"
                            onClick={() => setHistoryTarget(row)}
                          >
                            <History className="h-3.5 w-3.5" />
                            Pagos ({row.payments.length})
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Dialog Nueva Cuenta por Pagar */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nueva cuenta por pagar</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Proveedor *</Label>
              <Select value={selectedSupplierId} onValueChange={setSelectedSupplierId}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar proveedor" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.rtn})
                    </SelectItem>
                  ))}
                  <SelectItem value={NEW_SUPPLIER_VALUE}>+ Nuevo proveedor</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {selectedSupplierId === NEW_SUPPLIER_VALUE && (
              <div className="grid gap-2 rounded-md border bg-muted/30 p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">RTN (14 dígitos) *</Label>
                  <Input
                    className="h-8 font-mono text-xs"
                    value={newSupplierRtn}
                    onChange={(e) => setNewSupplierRtn(e.target.value)}
                    placeholder="08019001223344"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Teléfono</Label>
                  <Input
                    className="h-8 text-xs"
                    value={newSupplierPhone}
                    onChange={(e) => setNewSupplierPhone(e.target.value)}
                    placeholder="2234-5678"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Nombre o razón social *</Label>
                  <Input
                    className="h-8 text-xs"
                    value={newSupplierName}
                    onChange={(e) => setNewSupplierName(e.target.value)}
                    placeholder="Proveedor Comercial, S.A."
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>N.º Factura / Referencia *</Label>
                <Input
                  className="font-mono"
                  value={documentReference}
                  onChange={(e) => setDocumentReference(e.target.value)}
                  placeholder="001-002-01-00001234"
                />
              </div>
              <div className="space-y-1">
                <Label>Monto total (L) *</Label>
                <Input
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Fecha de emisión *</Label>
                <Input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Fecha de vencimiento *</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Concepto / Descripción</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Pedido de mercadería o alquiler mensual"
              />
            </div>

            <div className="space-y-1">
              <Label>Notas</Label>
              <Textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observaciones adicionales..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCreatePayable}>
              {saving ? "Guardando..." : "Guardar cuenta"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Registrar Pago a Proveedor */}
      <Dialog open={!!payTarget} onOpenChange={(o) => !o && setPayTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar pago a proveedor</DialogTitle>
            <DialogDescription>
              {payTarget &&
                `${payTarget.supplierName} · Doc. ${payTarget.documentReference} · Saldo: ${formatLempiras(payTarget.balanceCents)}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Monto a pagar (L) *</Label>
              <Input value={payAmountStr} onChange={(e) => setPayAmountStr(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Método de pago</Label>
              <Select
                value={payMethod}
                onValueChange={(v) => setPayMethod(v as PayablePaymentMethod)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TRANSFERENCIA">Transferencia bancaria</SelectItem>
                  <SelectItem value="CHEQUE">Cheque</SelectItem>
                  <SelectItem value="EFECTIVO">Efectivo</SelectItem>
                  <SelectItem value="TARJETA">Tarjeta</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Referencia / N.º Cheque</Label>
              <Input
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="Ej. BAC-TRF-55201 o CHQ-00188"
              />
            </div>

            {payMethod === "EFECTIVO" && openCashSessionId && (
              <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-2.5">
                <Checkbox
                  id="cxp-deduct-cash"
                  checked={deductCash}
                  onCheckedChange={(v) => setDeductCash(v === true)}
                />
                <Label htmlFor="cxp-deduct-cash" className="text-xs font-normal">
                  Descontar como retiro en el turno de caja abierto
                </Label>
              </div>
            )}

            <div className="space-y-1">
              <Label>Notas</Label>
              <Input
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Opcional"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayTarget(null)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleRecordPayment}>
              {saving ? "Registrando..." : "Confirmar pago"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Historial de Pagos */}
      <Dialog open={!!historyTarget} onOpenChange={(o) => !o && setHistoryTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Historial de pagos</DialogTitle>
            <DialogDescription>
              {historyTarget &&
                `${historyTarget.supplierName} · ${historyTarget.documentReference}`}
            </DialogDescription>
          </DialogHeader>
          {historyTarget && historyTarget.payments.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Aún no se han registrado pagos en esta cuenta.
            </p>
          ) : (
            <div className="space-y-2">
              {historyTarget?.payments.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-md border p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {p.method} {p.reference ? `· ${p.reference}` : ""}
                    </p>
                    <p className="text-muted-foreground">
                      {formatHondurasDateTime(new Date(p.paidAtIso))} · {p.userName}
                    </p>
                    {p.notes && <p className="mt-0.5 text-muted-foreground">{p.notes}</p>}
                  </div>
                  <span className="text-sm font-bold tabular-nums text-emerald-700">
                    {formatLempiras(p.amountCents)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
