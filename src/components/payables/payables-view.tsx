"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CreditCard,
  DollarSign,
  History,
  ListChecks,
  Plus,
  Search,
} from "lucide-react";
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
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  EvaluatedInstallment,
  InstallmentFrequency,
  PayablePaymentMethod,
  PayableStatus,
  PayableType,
  summarizePayables,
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
  payableType: PayableType;
  supplierId: string;
  supplierName: string;
  supplierRtn: string;
  supplierPhone: string | null;
  documentReference: string;
  description: string | null;
  purchaseClass: string | null;
  issueDate: string;
  dueDate: string;
  installmentCount: number;
  installmentFrequency: string | null;
  interestRateBps: number;
  originalAmountCents: number;
  paidAmountCents: number;
  balanceCents: number;
  status: PayableStatus;
  daysOverdue: number;
  daysUntilDue: number;
  completionPercent: number;
  totalInstallments: number;
  paidInstallments: number;
  overdueInstallments: number;
  nextDueDate: string | null;
  installments: EvaluatedInstallment[];
  notes: string | null;
  payments: PayablePaymentItem[];
}

interface SupplierOption {
  id: string;
  rtn: string;
  name: string;
  phone: string | null;
}

interface BankAccountOption {
  id: string;
  accountCode: string;
  bankName: string;
  accountName: string;
  isDefault: boolean;
}

const NEW_SUPPLIER_VALUE = "__NEW__";
const NO_BANK_VALUE = "__NONE__";

const FREQUENCY_LABELS: Record<string, string> = {
  MENSUAL: "Mensual",
  QUINCENAL: "Quincenal",
  SEMANAL: "Semanal",
};

function defaultDueDatePlusDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map((v) => Number.parseInt(v, 10));
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function PayablesView({
  defaultDateIso,
  rows,
  suppliers,
  openCashSessionId,
  bankAccounts = [],
}: {
  defaultDateIso: string;
  rows: PayableRow[];
  suppliers: SupplierOption[];
  openCashSessionId: string | null;
  bankAccounts?: BankAccountOption[];
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  // Filtro unificado por modalidad (Todas / Corrientes / Al crédito)
  const [typeFilter, setTypeFilter] = useState<"TODAS" | PayableType>("TODAS");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"TODOS" | PayableStatus>("TODOS");

  // Modal nueva cuenta por pagar (corriente o al crédito)
  const [createOpen, setCreateOpen] = useState(false);
  const [newPayableType, setNewPayableType] = useState<PayableType>("CORRIENTE");
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    suppliers[0]?.id ?? NEW_SUPPLIER_VALUE,
  );
  const [newSupplierRtn, setNewSupplierRtn] = useState("");
  const [newSupplierName, setNewSupplierName] = useState("");
  const [newSupplierPhone, setNewSupplierPhone] = useState("");
  const [documentReference, setDocumentReference] = useState("");
  const [description, setDescription] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [installmentCountStr, setInstallmentCountStr] = useState("6");
  const [installmentFrequency, setInstallmentFrequency] =
    useState<InstallmentFrequency>("MENSUAL");
  const [interestRateStr, setInterestRateStr] = useState("0");
  const [issueDate, setIssueDate] = useState(defaultDateIso);
  const [dueDate, setDueDate] = useState(() => defaultDueDatePlusDays(defaultDateIso, 30));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Modal registrar pago
  const [payTarget, setPayTarget] = useState<PayableRow | null>(null);
  const [payAmountStr, setPayAmountStr] = useState("");
  const [payMethod, setPayMethod] = useState<PayablePaymentMethod>("TRANSFERENCIA");
  const [payBankAccountId, setPayBankAccountId] = useState<string>(
    bankAccounts.find((b) => b.isDefault)?.id ?? bankAccounts[0]?.id ?? NO_BANK_VALUE,
  );
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [deductCash, setDeductCash] = useState(true);

  // Modal cuotas e historial
  const [detailTarget, setDetailTarget] = useState<PayableRow | null>(null);

  const counts = useMemo(() => {
    const corriente = rows.filter((r) => r.payableType === "CORRIENTE").length;
    const credito = rows.filter((r) => r.payableType === "CREDITO").length;
    return { todas: rows.length, corriente, credito };
  }, [rows]);

  // Subconjunto por modalidad para KPIs dinámicos
  const rowsByType = useMemo(() => {
    if (typeFilter === "TODAS") return rows;
    return rows.filter((r) => r.payableType === typeFilter);
  }, [rows, typeFilter]);

  const activeSummary = useMemo(
    () =>
      summarizePayables(
        rowsByType.map((r) => ({
          originalAmountCents: r.originalAmountCents,
          paidAmountCents: r.paidAmountCents,
          evaluation: {
            balanceCents: r.balanceCents,
            status: r.status,
            daysUntilDue: r.daysUntilDue,
          },
        })),
      ),
    [rowsByType],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rowsByType.filter((row) => {
      if (statusFilter !== "TODOS" && row.status !== statusFilter) return false;
      if (q.length > 0) {
        const hay =
          `${row.supplierName} ${row.supplierRtn} ${row.documentReference} ${row.description ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rowsByType, search, statusFilter]);

  // Vista previa del monto de cuota en el modal de alta
  const estimatedInstallmentCents = useMemo(() => {
    if (newPayableType !== "CREDITO") return null;
    const count = Number.parseInt(installmentCountStr, 10);
    if (!Number.isSafeInteger(count) || count < 1) return null;
    try {
      const total = lempirasToCents(amountStr);
      if (total <= 0) return null;
      return Math.floor(total / count);
    } catch {
      return null;
    }
  }, [newPayableType, installmentCountStr, amountStr]);

  const openCreateModal = (defaultType?: PayableType) => {
    setNewPayableType(defaultType ?? (typeFilter === "CREDITO" ? "CREDITO" : "CORRIENTE"));
    setCreateOpen(true);
  };

  const openPayModal = (row: PayableRow, suggestedCents?: number) => {
    setPayTarget(row);
    const nextUnpaidInst = row.installments.find((i) => i.balanceCents > 0);
    const defaultPayCents =
      suggestedCents ??
      (row.payableType === "CREDITO" && nextUnpaidInst
        ? nextUnpaidInst.balanceCents
        : row.balanceCents);
    setPayAmountStr((defaultPayCents / 100).toFixed(2));
    setPayMethod("TRANSFERENCIA");
    setPayBankAccountId(
      bankAccounts.find((b) => b.isDefault)?.id ?? bankAccounts[0]?.id ?? NO_BANK_VALUE,
    );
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

    const installmentCount =
      newPayableType === "CREDITO" ? Number.parseInt(installmentCountStr, 10) : 1;
    if (
      newPayableType === "CREDITO" &&
      (!Number.isSafeInteger(installmentCount) || installmentCount < 1 || installmentCount > 120)
    ) {
      toast.error("Ingrese un número de cuotas entre 1 y 120.");
      return;
    }

    let interestRateBps = 0;
    if (newPayableType === "CREDITO" && interestRateStr.trim()) {
      try {
        interestRateBps = lempirasToCents(interestRateStr); // 12.50% -> 1250 bps exacto en enteros
      } catch {
        toast.error("Tasa de interés inválida.");
        return;
      }
    }

    const isNewSupplier = selectedSupplierId === NEW_SUPPLIER_VALUE;
    setSaving(true);
    const res = await createPayableAction({
      userId: activeUser.id,
      supplierId: isNewSupplier ? null : selectedSupplierId,
      supplierRtn: isNewSupplier ? newSupplierRtn : null,
      supplierName: isNewSupplier ? newSupplierName : null,
      supplierPhone: isNewSupplier ? newSupplierPhone : null,
      payableType: newPayableType,
      documentReference,
      description: description.trim() || null,
      originalAmountCents,
      installmentCount,
      installmentFrequency: newPayableType === "CREDITO" ? installmentFrequency : null,
      interestRateBps,
      issueDate,
      dueDate,
      notes: notes.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(
      newPayableType === "CREDITO"
        ? `Cuenta por pagar al crédito creada (${installmentCount} cuotas).`
        : "Cuenta por pagar registrada.",
    );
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
      bankAccountId:
        payMethod !== "EFECTIVO" && payBankAccountId !== NO_BANK_VALUE ? payBankAccountId : null,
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
    setDetailTarget(null);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cuentas por Pagar</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() => openCreateModal("CREDITO")}
          >
            <CreditCard className="h-4 w-4" />
            Nueva al crédito
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => openCreateModal("CORRIENTE")}>
            <Plus className="h-4 w-4" />
            Nueva cuenta
          </Button>
        </div>
      </div>

      {/* Filtro principal unificado: Todas / Corrientes / Al crédito */}
      <div data-tour="cxp-type-filter">
        <Tabs
          value={typeFilter}
          onValueChange={(v) => setTypeFilter(v as "TODAS" | PayableType)}
        >
          <TabsList>
            <TabsTrigger value="TODAS">Todas ({counts.todas})</TabsTrigger>
            <TabsTrigger value="CORRIENTE">Corrientes ({counts.corriente})</TabsTrigger>
            <TabsTrigger value="CREDITO" className="gap-1.5">
              <CreditCard className="h-3.5 w-3.5" />
              Al crédito ({counts.credito})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* KPIs dinámicos según filtro activo */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="cxp-kpis">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Saldo por pagar
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {formatLempiras(activeSummary.totalBalanceCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {activeSummary.activeCount} activa(s) · {activeSummary.paidCount} pagada(s)
            </p>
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
              {formatLempiras(activeSummary.overdueBalanceCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {activeSummary.overdueCount} cuenta(s) en mora
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Progreso completado
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold tabular-nums">
                {activeSummary.overallCompletionPercent} %
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {formatLempiras(activeSummary.totalPaidCents)}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={
                  activeSummary.overallCompletionPercent === 100
                    ? "h-full bg-emerald-500 transition-all"
                    : "h-full bg-primary transition-all"
                }
                style={{ width: `${activeSummary.overallCompletionPercent}%` }}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Por vencer (7 días)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-amber-700">
              {formatLempiras(activeSummary.dueSoonBalanceCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Total contratado: {formatLempiras(activeSummary.totalOriginalCents)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabla unificada con progreso y estado de vencimiento */}
      <Card data-tour="cxp-table">
        <CardHeader className="pb-3" data-tour="cxp-actions">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">
              {typeFilter === "CREDITO"
                ? `Cuentas por pagar al crédito (${filtered.length})`
                : typeFilter === "CORRIENTE"
                  ? `Cuentas por pagar corrientes (${filtered.length})`
                  : `Todas las obligaciones con proveedores (${filtered.length})`}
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
                  <TableHead>Modalidad / Documento</TableHead>
                  <TableHead className="min-w-[170px]">Progreso completado</TableHead>
                  <TableHead>Vencimiento</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                      No hay cuentas por pagar con los filtros seleccionados.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((row) => {
                    const isCredit = row.payableType === "CREDITO";
                    const barColor =
                      row.status === "PAGADA"
                        ? "bg-emerald-500"
                        : row.status === "VENCIDA"
                          ? "bg-red-500"
                          : "bg-primary";
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <p className="text-sm font-medium">{row.supplierName}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            RTN: {row.supplierRtn}
                          </p>
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isCredit ? (
                              <Badge
                                variant="outline"
                                className="border-indigo-200 bg-indigo-50 text-[10px] text-indigo-800"
                              >
                                Al crédito · {row.totalInstallments}{" "}
                                {row.totalInstallments === 1 ? "cuota" : "cuotas"}
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-[10px]">
                                Corriente
                              </Badge>
                            )}
                            <span className="font-mono text-xs">{row.documentReference}</span>
                          </div>
                          {row.description && (
                            <p className="mt-0.5 max-w-xs truncate text-[11px] text-muted-foreground">
                              {row.description}
                            </p>
                          )}
                        </TableCell>

                        {/* Progreso completado */}
                        <TableCell>
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs tabular-nums">
                              <span className="font-semibold">{row.completionPercent} %</span>
                              <span className="text-[11px] text-muted-foreground">
                                {isCredit
                                  ? `${row.paidInstallments}/${row.totalInstallments} cuotas`
                                  : `${formatLempiras(row.paidAmountCents)} / ${formatLempiras(row.originalAmountCents)}`}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={`h-full transition-all ${barColor}`}
                                style={{ width: `${row.completionPercent}%` }}
                              />
                            </div>
                            {isCredit && (
                              <p className="text-[10px] tabular-nums text-muted-foreground">
                                {formatLempiras(row.paidAmountCents)} de{" "}
                                {formatLempiras(row.originalAmountCents)}
                              </p>
                            )}
                          </div>
                        </TableCell>

                        {/* Vencimiento y mora */}
                        <TableCell className="text-xs">
                          <p>
                            {isCredit && row.nextDueDate
                              ? `Próx: ${formatHondurasDate(row.nextDueDate)}`
                              : formatHondurasDate(row.dueDate)}
                          </p>
                          {row.daysOverdue > 0 && (
                            <p className="font-semibold text-red-700">
                              +{row.daysOverdue} día(s) mora
                              {isCredit && row.overdueInstallments > 0
                                ? ` (${row.overdueInstallments} cuota${row.overdueInstallments > 1 ? "s" : ""})`
                                : ""}
                            </p>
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
                              onClick={() => setDetailTarget(row)}
                            >
                              {isCredit ? (
                                <>
                                  <ListChecks className="h-3.5 w-3.5" />
                                  Cuotas
                                </>
                              ) : (
                                <>
                                  <History className="h-3.5 w-3.5" />
                                  Pagos ({row.payments.length})
                                </>
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Dialog Nueva Cuenta por Pagar (Corriente o Al Crédito) */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {newPayableType === "CREDITO"
                ? "Nueva cuenta por pagar al crédito"
                : "Nueva cuenta por pagar"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Modalidad *</Label>
                <Select
                  value={newPayableType}
                  onValueChange={(v) => setNewPayableType(v as PayableType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CORRIENTE">Corriente (pago único)</SelectItem>
                    <SelectItem value="CREDITO">Al crédito (plan de cuotas)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Proveedor *</Label>
                <Select value={selectedSupplierId} onValueChange={setSelectedSupplierId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar" />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={NEW_SUPPLIER_VALUE}>+ Nuevo proveedor</SelectItem>
                  </SelectContent>
                </Select>
              </div>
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
                <Label>N.º Factura / Contrato *</Label>
                <Input
                  className="font-mono"
                  value={documentReference}
                  onChange={(e) => setDocumentReference(e.target.value)}
                  placeholder={
                    newPayableType === "CREDITO" ? "CRED-2026-001" : "001-002-01-00001234"
                  }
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

            {newPayableType === "CREDITO" && (
              <div className="space-y-2 rounded-md border border-indigo-200 bg-indigo-50/50 p-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">N.º Cuotas *</Label>
                    <Input
                      type="number"
                      min={1}
                      max={120}
                      className="h-8 bg-white text-xs"
                      value={installmentCountStr}
                      onChange={(e) => setInstallmentCountStr(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Frecuencia</Label>
                    <Select
                      value={installmentFrequency}
                      onValueChange={(v) => setInstallmentFrequency(v as InstallmentFrequency)}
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
                  <div className="space-y-1">
                    <Label className="text-xs">Interés % (opc.)</Label>
                    <Input
                      className="h-8 bg-white text-xs"
                      value={interestRateStr}
                      onChange={(e) => setInterestRateStr(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                </div>
                {estimatedInstallmentCents !== null && (
                  <p className="text-xs font-medium text-indigo-900">
                    Cuota estimada: {formatLempiras(estimatedInstallmentCents)} (
                    {FREQUENCY_LABELS[installmentFrequency]})
                  </p>
                )}
              </div>
            )}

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
                <Label>
                  {newPayableType === "CREDITO" ? "Vencimiento 1.ª cuota *" : "Fecha vencimiento *"}
                </Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Concepto / Descripción</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Financiamiento de equipo o mercadería"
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
                `${payTarget.supplierName} · ${payTarget.documentReference} · Saldo: ${formatLempiras(payTarget.balanceCents)}`}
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
            {payMethod !== "EFECTIVO" && bankAccounts.length > 0 && (
              <div className="space-y-1">
                <Label>Cuenta bancaria a debitar (1102)</Label>
                <Select value={payBankAccountId} onValueChange={setPayBankAccountId}>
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

      {/* Dialog Plan de Cuotas + Historial de Pagos */}
      <Dialog open={!!detailTarget} onOpenChange={(o) => !o && setDetailTarget(null)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {detailTarget?.payableType === "CREDITO"
                ? "Plan de cuotas y pagos"
                : "Historial de pagos"}
            </DialogTitle>
            <DialogDescription>
              {detailTarget &&
                `${detailTarget.supplierName} · ${detailTarget.documentReference} · ${detailTarget.completionPercent} % completado`}
            </DialogDescription>
          </DialogHeader>

          {detailTarget && (
            <div className="space-y-4">
              {/* Barra de progreso general */}
              <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    Avance: {detailTarget.completionPercent} % (
                    {formatLempiras(detailTarget.paidAmountCents)} /{" "}
                    {formatLempiras(detailTarget.originalAmountCents)})
                  </span>
                  <span className="font-bold tabular-nums">
                    Saldo: {formatLempiras(detailTarget.balanceCents)}
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={
                      detailTarget.status === "PAGADA"
                        ? "h-full bg-emerald-500"
                        : detailTarget.status === "VENCIDA"
                          ? "h-full bg-red-500"
                          : "h-full bg-primary"
                    }
                    style={{ width: `${detailTarget.completionPercent}%` }}
                  />
                </div>
                {detailTarget.payableType === "CREDITO" && (
                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                    <span>
                      Cuotas pagadas: <strong>{detailTarget.paidInstallments}</strong> /{" "}
                      {detailTarget.totalInstallments}
                    </span>
                    {detailTarget.installmentFrequency && (
                      <span>
                        Frecuencia:{" "}
                        <strong>
                          {FREQUENCY_LABELS[detailTarget.installmentFrequency] ??
                            detailTarget.installmentFrequency}
                        </strong>
                      </span>
                    )}
                    {detailTarget.interestRateBps > 0 && (
                      <span>
                        Tasa: <strong>{(detailTarget.interestRateBps / 100).toFixed(2)} %</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Tabla de cuotas si es al crédito */}
              {detailTarget.installments.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                      <CalendarClock className="h-4 w-4 text-primary" />
                      Calendario de cuotas
                    </h4>
                    {detailTarget.balanceCents > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => openPayModal(detailTarget)}
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        Pagar próxima cuota
                      </Button>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Cuota</TableHead>
                          <TableHead>Vencimiento</TableHead>
                          <TableHead className="text-right">Monto</TableHead>
                          <TableHead className="text-right">Pagado</TableHead>
                          <TableHead>Estado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detailTarget.installments.map((inst) => (
                          <TableRow key={inst.installmentNumber}>
                            <TableCell className="font-mono text-xs font-semibold">
                              #{inst.installmentNumber} / {detailTarget.totalInstallments}
                            </TableCell>
                            <TableCell className="text-xs">
                              {formatHondurasDate(inst.dueDate)}
                              {inst.daysOverdue > 0 && (
                                <span className="ml-1.5 font-medium text-red-700">
                                  (+{inst.daysOverdue} d)
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(inst.amountCents)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(inst.paidAmountCents)}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={
                                  inst.status === "PAGADA"
                                    ? "border-emerald-200 bg-emerald-50 text-[11px] text-emerald-700"
                                    : inst.status === "VENCIDA"
                                      ? "border-red-300 bg-red-50 text-[11px] text-red-800"
                                      : "border-amber-200 bg-amber-50 text-[11px] text-amber-800"
                                }
                              >
                                {inst.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              <Separator />

              {/* Historial de pagos */}
              <div className="space-y-2">
                <h4 className="text-sm font-semibold">
                  Pagos registrados ({detailTarget.payments.length})
                </h4>
                {detailTarget.payments.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    Aún no se han registrado pagos en esta cuenta.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detailTarget.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-md border p-2.5 text-xs"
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
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
