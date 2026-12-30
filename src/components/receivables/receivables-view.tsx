"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DollarSign, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { recordReceivablePaymentAction } from "@/app/actions/fiscal-actions";
import { useDemoUser } from "@/components/layout/demo-user-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { ReceivableStatus } from "@/domain/sales/receivables";
import { formatHondurasDate } from "@/domain/sar/dates";
import { formatLempiras, lempirasToCents, sumMoney } from "@/domain/sar/money";

interface ReceivableRow {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string | null;
  dueDate: string;
  originalAmountCents: number;
  paidAmountCents: number;
  balanceCents: number;
  status: ReceivableStatus;
  daysOverdue: number;
  whatsappUrl: string | null;
  paymentCount: number;
}

interface BankAccountOption {
  id: string;
  accountCode: string;
  bankName: string;
  accountName: string;
  isDefault: boolean;
}

const NO_BANK_VALUE = "__NONE__";

export function ReceivablesView({
  rows,
  openCashSessionId,
  bankAccounts = [],
}: {
  rows: ReceivableRow[];
  openCashSessionId: string | null;
  bankAccounts?: BankAccountOption[];
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [selected, setSelected] = useState<ReceivableRow | null>(null);
  const [amountStr, setAmountStr] = useState("");
  const [method, setMethod] = useState<"EFECTIVO" | "TARJETA" | "TRANSFERENCIA">("TRANSFERENCIA");
  const [bankAccountId, setBankAccountId] = useState<string>(
    bankAccounts.find((b) => b.isDefault)?.id ?? bankAccounts[0]?.id ?? NO_BANK_VALUE,
  );
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);

  const totalPending = sumMoney(rows.map((r) => r.balanceCents));
  const totalOverdue = sumMoney(
    rows.filter((r) => r.status === "VENCIDA").map((r) => r.balanceCents),
  );

  const openPaymentModal = (row: ReceivableRow) => {
    setSelected(row);
    setAmountStr((row.balanceCents / 100).toFixed(2));
    setBankAccountId(
      bankAccounts.find((b) => b.isDefault)?.id ?? bankAccounts[0]?.id ?? NO_BANK_VALUE,
    );
    setReference("");
  };

  const handleRecordPayment = async () => {
    if (!selected) return;
    let amt = 0;
    try {
      amt = lempirasToCents(amountStr);
    } catch {
      toast.error("Monto de abono inválido.");
      return;
    }

    setSaving(true);
    const res = await recordReceivablePaymentAction({
      receivableId: selected.id,
      userId: activeUser.id,
      cashSessionId: openCashSessionId,
      bankAccountId:
        method !== "EFECTIVO" && bankAccountId !== NO_BANK_VALUE ? bankAccountId : null,
      amountCents: amt,
      method,
      reference: reference.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Abono registrado correctamente.");
    setSelected(null);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cuentas por Cobrar</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-3" data-tour="cxc-kpis">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Saldo total por cobrar
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums">
            {formatLempiras(totalPending)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Saldo vencido
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-red-700">
            {formatLempiras(totalOverdue)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Cuentas activas
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums">
            {rows.filter((r) => r.balanceCents > 0).length}
          </CardContent>
        </Card>
      </div>

      <Card data-tour="cxc-table">
        <CardHeader>
          <CardTitle className="text-base">Cartera de clientes al crédito</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Factura</TableHead>
                  <TableHead>Vencimiento</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Original</TableHead>
                  <TableHead className="text-right">Abonado</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <p className="text-sm font-medium">{r.customerName}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.customerPhone ? `Tel: ${r.customerPhone}` : "Sin teléfono"}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/facturas/${r.invoiceId}`}
                        className="font-mono text-xs text-primary hover:underline"
                      >
                        {r.invoiceNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatHondurasDate(r.dueDate)}
                      {r.daysOverdue > 0 && (
                        <p className="font-medium text-red-700">+{r.daysOverdue} día(s) mora</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          r.status === "PAGADA"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : r.status === "VENCIDA"
                              ? "border-red-300 bg-red-50 text-red-800"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                        }
                      >
                        {r.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(r.originalAmountCents)}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(r.paidAmountCents)}
                    </TableCell>
                    <TableCell className="text-right text-sm font-bold tabular-nums">
                      {formatLempiras(r.balanceCents)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {r.balanceCents > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1 text-xs"
                            onClick={() => openPaymentModal(r)}
                          >
                            <DollarSign className="h-3.5 w-3.5" />
                            Abonar
                          </Button>
                        )}
                        {r.whatsappUrl && (
                          <Button
                            asChild
                            size="sm"
                            variant="secondary"
                            className="gap-1 bg-emerald-50 text-xs text-emerald-800 hover:bg-emerald-100"
                          >
                            <a href={r.whatsappUrl} target="_blank" rel="noopener noreferrer">
                              <MessageCircle className="h-3.5 w-3.5" />
                              Recordar por WhatsApp
                            </a>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Dialog Registrar Abono */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar abono</DialogTitle>
            <DialogDescription>
              {selected &&
                `${selected.customerName} · Factura ${selected.invoiceNumber} · Saldo pendiente: ${formatLempiras(selected.balanceCents)}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Monto a abonar (L)</Label>
              <Input value={amountStr} onChange={(e) => setAmountStr(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Método de pago</Label>
              <Select
                value={method}
                onValueChange={(v) => setMethod(v as "EFECTIVO" | "TARJETA" | "TRANSFERENCIA")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TRANSFERENCIA">Transferencia</SelectItem>
                  <SelectItem value="EFECTIVO">Efectivo</SelectItem>
                  <SelectItem value="TARJETA">Tarjeta</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {method !== "EFECTIVO" && bankAccounts.length > 0 && (
              <div className="space-y-1">
                <Label>Cuenta bancaria a acreditar (1102)</Label>
                <Select value={bankAccountId} onValueChange={setBankAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar cuenta bancaria" />
                  </SelectTrigger>
                  <SelectContent>
                    {bankAccounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.accountCode} · {acc.bankName} ({acc.accountName})
                      </SelectItem>
                    ))}
                    <SelectItem value={NO_BANK_VALUE}>No registrar movimiento en Bancos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label>Referencia bancaria / recibo</Label>
              <Input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Ej. BAC-TRF-10294"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleRecordPayment}>
              {saving ? "Registrando..." : "Guardar abono"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
