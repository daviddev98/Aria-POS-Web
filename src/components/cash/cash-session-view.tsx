"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Lock, Printer, Unlock, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
  closeCashSessionAction,
  openCashSessionAction,
  recordCashMovementAction,
} from "@/app/actions/fiscal-actions";
import { useDemoUser } from "@/components/layout/demo-user-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  calculateCashCountCents,
  HONDURAS_DENOMINATIONS_CENTS,
} from "@/domain/sales/cash-session";
import { formatHondurasDateTime } from "@/domain/sar/dates";
import { formatLempiras, lempirasToCents } from "@/domain/sar/money";

interface OpenSessionData {
  id: string;
  cashierName: string;
  openedAtIso: string;
  openingFundCents: number;
  cashSalesNetCents: number;
  cardSalesCents: number;
  transferSalesCents: number;
  creditSalesCents: number;
  cashInCents: number;
  cashOutCents: number;
  expectedCashCents: number;
  invoiceCount: number;
  movements: Array<{
    id: string;
    type: string;
    amountCents: number;
    reason: string;
    userName: string;
    createdAtIso: string;
  }>;
}

interface ClosedSessionRow {
  id: string;
  cashierName: string;
  openedAtIso: string;
  closedAtIso: string | null;
  openingFundCents: number;
  expectedCashCents: number;
  countedCashCents: number;
  differenceCents: number;
  closeStatus: string;
  notes: string | null;
}

export function CashSessionView({
  emissionPointId,
  openSession,
  closedSessions,
}: {
  emissionPointId: string;
  openSession: OpenSessionData | null;
  closedSessions: ClosedSessionRow[];
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [openingFundStr, setOpeningFundStr] = useState("3000.00");
  const [openNotes, setOpenNotes] = useState("");
  const [movType, setMovType] = useState<"INGRESO" | "RETIRO">("RETIRO");
  const [movAmountStr, setMovAmountStr] = useState("");
  const [movReason, setMovReason] = useState("");
  const [closeNotes, setCloseNotes] = useState("");
  const [busy, setBusy] = useState(false);

  // Arqueo por denominaciones
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>(() => {
    const init: Record<number, number> = {};
    for (const d of HONDURAS_DENOMINATIONS_CENTS) {
      init[d] = 0;
    }
    return init;
  });

  const countedCashCents = useMemo(() => {
    return calculateCashCountCents(
      HONDURAS_DENOMINATIONS_CENTS.map((d) => ({
        denominationCents: d,
        quantity: denomCounts[d] ?? 0,
      })),
    );
  }, [denomCounts]);

  const diffCents = openSession ? countedCashCents - openSession.expectedCashCents : 0;

  const handleOpenShift = async () => {
    let fundCents = 0;
    try {
      fundCents = lempirasToCents(openingFundStr);
    } catch {
      toast.error("Fondo inicial inválido.");
      return;
    }
    setBusy(true);
    const res = await openCashSessionAction({
      userId: activeUser.id,
      emissionPointId,
      openingFundCents: fundCents,
      notes: openNotes.trim() || null,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Turno de caja abierto correctamente.");
    router.refresh();
  };

  const handleAddMovement = async () => {
    if (!openSession) return;
    let amt = 0;
    try {
      amt = lempirasToCents(movAmountStr);
    } catch {
      toast.error("Monto inválido.");
      return;
    }
    setBusy(true);
    const res = await recordCashMovementAction({
      cashSessionId: openSession.id,
      userId: activeUser.id,
      type: movType,
      amountCents: amt,
      reason: movReason,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setMovAmountStr("");
    setMovReason("");
    toast.success("Movimiento de efectivo registrado.");
    router.refresh();
  };

  const handleCloseShift = async () => {
    if (!openSession) return;
    setBusy(true);
    const res = await closeCashSessionAction({
      cashSessionId: openSession.id,
      userId: activeUser.id,
      denominations: HONDURAS_DENOMINATIONS_CENTS.map((d) => ({
        denominationCents: d,
        quantity: denomCounts[d] ?? 0,
      })),
      notes: closeNotes.trim() || null,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Caja cerrada (${res.data.closeStatus}).`);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Caja y Turnos</h1>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          Imprimir resumen
        </Button>
      </div>

      {!openSession ? (
        <Card className="max-w-lg" data-tour="caja-open-form">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Unlock className="h-5 w-5 text-emerald-600" />
              Abrir turno de caja
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label>Fondo inicial (L)</Label>
              <Input
                value={openingFundStr}
                onChange={(e) => setOpeningFundStr(e.target.value)}
                placeholder="3000.00"
              />
            </div>
            <div className="space-y-1">
              <Label>Observaciones</Label>
              <Input
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder="Turno matutino"
              />
            </div>
            <Button disabled={busy} onClick={handleOpenShift}>
              {busy ? "Abriendo..." : "Abrir turno de caja"}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Resumen del turno abierto + movimientos */}
          <div className="space-y-4 lg:col-span-6">
            <Card className="print-letter" data-tour="caja-summary">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Wallet className="h-5 w-5 text-emerald-600" />
                    Turno activo
                  </CardTitle>
                  <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                    ABIERTA
                  </Badge>
                </div>
                <CardDescription>
                  Cajero: {openSession.cashierName} · Apertura:{" "}
                  {formatHondurasDateTime(new Date(openSession.openedAtIso))}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Fondo inicial:</span>
                  <span className="font-medium">{formatLempiras(openSession.openingFundCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Ventas y cobros neto en efectivo ({openSession.invoiceCount} fact.):
                  </span>
                  <span className="font-medium text-emerald-700">
                    +{formatLempiras(openSession.cashSalesNetCents)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Ingresos de efectivo:</span>
                  <span>+{formatLempiras(openSession.cashInCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Retiros de efectivo:</span>
                  <span className="text-red-700">-{formatLempiras(openSession.cashOutCents)}</span>
                </div>
                <Separator />
                <div className="flex justify-between text-base font-bold">
                  <span>Efectivo esperado en caja:</span>
                  <span className="text-primary">
                    {formatLempiras(openSession.expectedCashCents)}
                  </span>
                </div>
                <Separator />
                <div className="space-y-1 text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground">Otros métodos del turno:</p>
                  <div className="flex justify-between">
                    <span>Tarjeta:</span>
                    <span>{formatLempiras(openSession.cardSalesCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Transferencia:</span>
                    <span>{formatLempiras(openSession.transferSalesCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Crédito (CxC):</span>
                    <span>{formatLempiras(openSession.creditSalesCents)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Registrar ingreso / retiro */}
            <Card className="no-print" data-tour="caja-movements">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Movimientos de efectivo del turno</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <Select
                      value={movType}
                      onValueChange={(v) => setMovType(v as "INGRESO" | "RETIRO")}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="INGRESO">Ingreso</SelectItem>
                        <SelectItem value="RETIRO">Retiro</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      className="h-8 text-xs"
                      placeholder="Monto (L)"
                      value={movAmountStr}
                      onChange={(e) => setMovAmountStr(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <Input
                      className="h-8 text-xs"
                      placeholder="Motivo (ej. Pago mensajero)"
                      value={movReason}
                      onChange={(e) => setMovReason(e.target.value)}
                    />
                  </div>
                </div>
                <Button size="sm" variant="secondary" disabled={busy} onClick={handleAddMovement}>
                  Registrar movimiento
                </Button>

                {openSession.movements.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    {openSession.movements.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          {m.type === "INGRESO" ? (
                            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5 text-red-600" />
                          )}
                          <div>
                            <p className="font-medium">{m.reason}</p>
                            <p className="text-[11px] text-muted-foreground">{m.userName}</p>
                          </div>
                        </div>
                        <span className="font-semibold tabular-nums">
                          {m.type === "INGRESO" ? "+" : "-"}
                          {formatLempiras(m.amountCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Arqueo por denominación de Lempiras y cierre */}
          <Card className="lg:col-span-6" data-tour="caja-arqueo">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-5 w-5 text-primary" />
                Arqueo y cierre de caja
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {HONDURAS_DENOMINATIONS_CENTS.map((denom) => {
                  const qty = denomCounts[denom] ?? 0;
                  return (
                    <div
                      key={denom}
                      className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-mono font-semibold">{formatLempiras(denom)}</span>
                      <Input
                        type="number"
                        min={0}
                        className="h-7 w-16 text-right text-xs tabular-nums"
                        value={qty}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value || "0", 10);
                          setDenomCounts((prev) => ({
                            ...prev,
                            [denom]: Number.isNaN(parsed) || parsed < 0 ? 0 : parsed,
                          }));
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5 rounded-lg border bg-muted/40 p-3 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total contado (arqueo):</span>
                  <span className="font-bold">{formatLempiras(countedCashCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Esperado en caja:</span>
                  <span>{formatLempiras(openSession.expectedCashCents)}</span>
                </div>
                <Separator />
                <div className="flex justify-between font-bold">
                  <span>
                    Diferencia (
                    {diffCents === 0 ? "CUADRADO" : diffCents > 0 ? "SOBRANTE" : "FALTANTE"}):
                  </span>
                  <span
                    className={
                      diffCents === 0
                        ? "text-emerald-700"
                        : diffCents > 0
                          ? "text-blue-700"
                          : "text-red-700"
                    }
                  >
                    {formatLempiras(diffCents)}
                  </span>
                </div>
              </div>

              <div className="no-print space-y-2">
                <Label className="text-xs">Notas del cierre</Label>
                <Textarea
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="Observaciones del cierre de turno..."
                  rows={2}
                />
                <Button className="w-full" disabled={busy} onClick={handleCloseShift}>
                  {busy ? "Cerrando turno..." : "Cerrar turno y registrar arqueo"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Historial de cierres */}
      <Card className="no-print" data-tour="caja-history">
        <CardHeader>
          <CardTitle className="text-base">Historial de turnos cerrados</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cajero</TableHead>
                  <TableHead>Cierre</TableHead>
                  <TableHead className="text-right">Fondo</TableHead>
                  <TableHead className="text-right">Esperado</TableHead>
                  <TableHead className="text-right">Contado</TableHead>
                  <TableHead className="text-right">Diferencia</TableHead>
                  <TableHead>Resultado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {closedSessions.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="text-sm font-medium">{s.cashierName}</TableCell>
                    <TableCell className="text-xs">
                      {s.closedAtIso ? formatHondurasDateTime(new Date(s.closedAtIso)) : "—"}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(s.openingFundCents)}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(s.expectedCashCents)}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(s.countedCashCents)}
                    </TableCell>
                    <TableCell className="text-right text-xs font-semibold tabular-nums">
                      {formatLempiras(s.differenceCents)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          s.closeStatus === "CUADRADO"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : s.closeStatus === "SOBRANTE"
                              ? "border-blue-200 bg-blue-50 text-blue-700"
                              : "border-red-200 bg-red-50 text-red-700"
                        }
                      >
                        {s.closeStatus}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
