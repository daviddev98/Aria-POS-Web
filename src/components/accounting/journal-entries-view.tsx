"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  BookOpen,
  BookText,
  CheckCircle2,
  Download,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  createJournalEntryAction,
  postJournalEntryAction,
  reverseJournalEntryAction,
  voidJournalEntryAction,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  AccountLedgerBalance,
  ChartAccountGroup,
  HONDURAS_CHART_OF_ACCOUNTS,
  JOURNAL_ENTRY_TEMPLATES,
  JOURNAL_ENTRY_TYPE_LABELS,
  JournalEntryStatus,
  JournalEntryTemplate,
  JournalEntryType,
  JournalOverviewSummary,
} from "@/domain/accounting/journal-entries";
import { formatHondurasDate } from "@/domain/sar/dates";
import { addMoney, formatLempiras, lempirasToCents, subtractMoney } from "@/domain/sar/money";

interface JournalEntryLineItem {
  id: string;
  lineNumber: number;
  accountCode: string;
  accountName: string;
  memo: string | null;
  debitCents: number;
  creditCents: number;
}

interface JournalEntryItem {
  id: string;
  entryNumber: string;
  entryDate: string;
  entryType: JournalEntryType;
  status: JournalEntryStatus;
  description: string;
  reference: string | null;
  totalDebitCents: number;
  totalCreditCents: number;
  reversalOfEntryId: string | null;
  voidReason: string | null;
  userName: string;
  createdAtIso: string;
  lines: JournalEntryLineItem[];
}

interface DraftLineRow {
  key: string;
  accountCode: string;
  memo: string;
  debitStr: string;
  creditStr: string;
}

const STATUS_BADGE: Record<JournalEntryStatus, string> = {
  CONTABILIZADA: "border-emerald-200 bg-emerald-50 text-emerald-700",
  BORRADOR: "border-amber-200 bg-amber-50 text-amber-800",
  ANULADA: "border-red-300 bg-red-50 text-red-800",
};

const GROUP_LABELS: Record<ChartAccountGroup, string> = {
  ACTIVO: "Activo",
  PASIVO: "Pasivo",
  PATRIMONIO: "Patrimonio",
  INGRESO: "Ingreso",
  COSTO_GASTO: "Costo / Gasto",
};

function parseOptionalCents(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  try {
    return lempirasToCents(trimmed);
  } catch {
    return -1;
  }
}

export function JournalEntriesView({
  defaultDateIso,
  entries,
  summary,
  accountBalances,
}: {
  defaultDateIso: string;
  entries: JournalEntryItem[];
  summary: JournalOverviewSummary;
  accountBalances: AccountLedgerBalance[];
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  // Filtros Libro Diario
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"TODOS" | JournalEntryType>("TODOS");
  const [statusFilter, setStatusFilter] = useState<"TODOS" | JournalEntryStatus>("TODOS");

  // Filtros Mayorización / Plan de Cuentas
  const [groupFilter, setGroupFilter] = useState<"TODOS" | ChartAccountGroup>("TODOS");
  const [onlyWithActivity, setOnlyWithActivity] = useState(false);

  // Modal Nueva Partida
  const [createOpen, setCreateOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(defaultDateIso);
  const [entryType, setEntryType] = useState<JournalEntryType>("DIARIO");
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLineRow[]>([
    { key: "l-1", accountCode: "5201", memo: "", debitStr: "", creditStr: "" },
    { key: "l-2", accountCode: "1102", memo: "", debitStr: "", creditStr: "" },
  ]);

  // Modal Reversión y Anulación
  const [reverseTarget, setReverseTarget] = useState<JournalEntryItem | null>(null);
  const [reversalDate, setReversalDate] = useState(defaultDateIso);
  const [reversalReason, setReversalReason] = useState("");

  const [voidTarget, setVoidTarget] = useState<JournalEntryItem | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const [saving, setSaving] = useState(false);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (typeFilter !== "TODOS" && e.entryType !== typeFilter) return false;
      if (statusFilter !== "TODOS" && e.status !== statusFilter) return false;
      if (q.length > 0) {
        const lineText = e.lines
          .map((l) => `${l.accountCode} ${l.accountName} ${l.memo ?? ""}`)
          .join(" ");
        const hay =
          `${e.entryNumber} ${e.description} ${e.reference ?? ""} ${lineText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, search, typeFilter, statusFilter]);

  const filteredLedger = useMemo(() => {
    return accountBalances.filter((a) => {
      if (groupFilter !== "TODOS" && a.group !== groupFilter) return false;
      if (onlyWithActivity && a.movementCount === 0) return false;
      return true;
    });
  }, [accountBalances, groupFilter, onlyWithActivity]);

  const activeAccountCount = useMemo(
    () => accountBalances.filter((a) => a.movementCount > 0).length,
    [accountBalances],
  );

  // Cuadre en vivo del editor de partida
  const liveTotals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    let hasInvalid = false;

    for (const row of draftLines) {
      const d = parseOptionalCents(row.debitStr);
      const c = parseOptionalCents(row.creditStr);
      if (d < 0 || c < 0) {
        hasInvalid = true;
      } else {
        debit = addMoney(debit, d);
        credit = addMoney(credit, c);
      }
    }

    const diff = subtractMoney(debit, credit);
    return {
      debit,
      credit,
      diff,
      hasInvalid,
      isBalanced: !hasInvalid && diff === 0 && debit > 0 && draftLines.length >= 2,
    };
  }, [draftLines]);

  const openNewEntryModal = () => {
    setEntryDate(defaultDateIso);
    setEntryType("DIARIO");
    setReference("");
    setDescription("");
    setDraftLines([
      { key: "l-1", accountCode: "5201", memo: "", debitStr: "", creditStr: "" },
      { key: "l-2", accountCode: "1102", memo: "", debitStr: "", creditStr: "" },
    ]);
    setCreateOpen(true);
  };

  const applyTemplate = (tpl: JournalEntryTemplate) => {
    setEntryType(tpl.entryType);
    setDescription(tpl.description);
    setDraftLines(
      tpl.lines.map((l, idx) => ({
        key: `tpl-${tpl.id}-${idx}`,
        accountCode: l.accountCode,
        memo: l.memo,
        debitStr: l.side === "DEBIT" ? "1000.00" : "",
        creditStr: l.side === "CREDIT" ? "1000.00" : "",
      })),
    );
  };

  const addDraftLine = () => {
    setDraftLines((prev) => [
      ...prev,
      {
        key: `l-${Date.now()}-${prev.length}`,
        accountCode: "1102",
        memo: "",
        debitStr: "",
        creditStr: "",
      },
    ]);
  };

  const removeDraftLine = (key: string) => {
    setDraftLines((prev) => (prev.length <= 2 ? prev : prev.filter((l) => l.key !== key)));
  };

  const updateDraftLine = (key: string, patch: Partial<DraftLineRow>) => {
    setDraftLines((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const autoBalanceLastLine = () => {
    if (draftLines.length < 2 || liveTotals.hasInvalid) return;
    if (liveTotals.diff === 0) return;

    const lastIdx = draftLines.length - 1;
    const last = draftLines[lastIdx]!;
    const lastDebit = parseOptionalCents(last.debitStr);
    const lastCredit = parseOptionalCents(last.creditStr);

    // Calcular diferencia sin la última línea
    const debitWithoutLast = subtractMoney(liveTotals.debit, Math.max(0, lastDebit));
    const creditWithoutLast = subtractMoney(liveTotals.credit, Math.max(0, lastCredit));
    const netDiff = subtractMoney(debitWithoutLast, creditWithoutLast);

    if (netDiff > 0) {
      updateDraftLine(last.key, { debitStr: "", creditStr: (netDiff / 100).toFixed(2) });
    } else if (netDiff < 0) {
      updateDraftLine(last.key, { debitStr: (Math.abs(netDiff) / 100).toFixed(2), creditStr: "" });
    }
  };

  const handleSaveEntry = async (postImmediately: boolean) => {
    if (liveTotals.hasInvalid) {
      toast.error("Hay montos con formato inválido en las líneas.");
      return;
    }

    const parsedLines = draftLines.map((row) => ({
      accountCode: row.accountCode,
      memo: row.memo.trim() || null,
      debitCents: parseOptionalCents(row.debitStr),
      creditCents: parseOptionalCents(row.creditStr),
    }));

    setSaving(true);
    const res = await createJournalEntryAction({
      userId: activeUser.id,
      entryDate,
      entryType,
      description,
      reference: reference.trim() || null,
      postImmediately,
      lines: parsedLines,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(
      postImmediately
        ? `Partida ${res.data.entryNumber} contabilizada y reflejada en Estados Financieros.`
        : `Borrador ${res.data.entryNumber} guardado.`,
    );
    setCreateOpen(false);
    router.refresh();
  };

  const handlePostDraft = async (entry: JournalEntryItem) => {
    setSaving(true);
    const res = await postJournalEntryAction({
      journalEntryId: entry.id,
      userId: activeUser.id,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Partida ${res.data.entryNumber} contabilizada.`);
    router.refresh();
  };

  const handleReverseEntry = async () => {
    if (!reverseTarget) return;
    setSaving(true);
    const res = await reverseJournalEntryAction({
      journalEntryId: reverseTarget.id,
      userId: activeUser.id,
      reversalDate,
      reason: reversalReason,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Contra-partida ${res.data.entryNumber} generada y contabilizada.`);
    setReverseTarget(null);
    setReversalReason("");
    router.refresh();
  };

  const handleVoidEntry = async () => {
    if (!voidTarget) return;
    setSaving(true);
    const res = await voidJournalEntryAction({
      journalEntryId: voidTarget.id,
      userId: activeUser.id,
      reason: voidReason,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Partida anulada con trazabilidad en auditoría.");
    setVoidTarget(null);
    setVoidReason("");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Partidas Contables</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
            <a href="/api/exports/journal-entries">
              <Download className="h-3.5 w-3.5" />
              CSV Libro Diario
            </a>
          </Button>
          <Button size="sm" className="gap-1.5 text-xs" onClick={openNewEntryModal}>
            <Plus className="h-3.5 w-3.5" />
            Nueva partida
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="partidas-kpis">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Partidas contabilizadas
            </CardTitle>
            {summary.allPostedBalanced && (
              <Badge
                variant="outline"
                className="gap-1 border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700"
              >
                <CheckCircle2 className="h-3 w-3" />
                Cuadradas
              </Badge>
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{summary.postedCount}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Reflejadas en Balance y Resultados
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Total Debe / Haber contabilizado
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-primary">
              {formatLempiras(summary.totalPostedDebitCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Haber: {formatLempiras(summary.totalPostedCreditCents)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Borradores pendientes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-amber-700">
              {summary.draftCount}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Sin efecto contable hasta contabilizar
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Cuentas con movimiento
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {activeAccountCount} / {accountBalances.length}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Anuladas: {summary.voidedCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs: Libro Diario vs Mayorización */}
      <Tabs defaultValue="diario" className="space-y-4" data-tour="partidas-tabs">
        <TabsList>
          <TabsTrigger value="diario" className="gap-1.5">
            <BookText className="h-4 w-4" />
            Libro Diario ({entries.length})
          </TabsTrigger>
          <TabsTrigger value="mayor" className="gap-1.5">
            <BookOpen className="h-4 w-4" />
            Plan de Cuentas y Mayorización
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: LIBRO DIARIO */}
        <TabsContent value="diario" className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-2 pt-4">
              <div className="relative min-w-[220px] flex-1">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar N.º partida, concepto, cuenta..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Select
                value={typeFilter}
                onValueChange={(v) => setTypeFilter(v as "TODOS" | JournalEntryType)}
              >
                <SelectTrigger className="h-8 w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos los tipos</SelectItem>
                  <SelectItem value="DIARIO">Partida de Diario</SelectItem>
                  <SelectItem value="AJUSTE">Partida de Ajuste</SelectItem>
                  <SelectItem value="APERTURA">Partida de Apertura</SelectItem>
                  <SelectItem value="CIERRE">Partida de Cierre</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as "TODOS" | JournalEntryStatus)}
              >
                <SelectTrigger className="h-8 w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos los estados</SelectItem>
                  <SelectItem value="CONTABILIZADA">Contabilizadas</SelectItem>
                  <SelectItem value="BORRADOR">Borradores</SelectItem>
                  <SelectItem value="ANULADA">Anuladas</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          {filteredEntries.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No se encontraron partidas contables con los filtros actuales.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredEntries.map((entry) => (
                <Card
                  key={entry.id}
                  className={entry.status === "ANULADA" ? "opacity-65" : undefined}
                >
                  <CardHeader className="pb-2">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-primary">
                            {entry.entryNumber}
                          </span>
                          <Badge variant="secondary" className="text-[10px]">
                            {JOURNAL_ENTRY_TYPE_LABELS[entry.entryType]}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${STATUS_BADGE[entry.status]}`}
                          >
                            {entry.status}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatHondurasDate(entry.entryDate)}
                          </span>
                          {entry.reference && (
                            <span className="font-mono text-xs text-muted-foreground">
                              · Ref: {entry.reference}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium">{entry.description}</p>
                        <p className="text-xs text-muted-foreground">
                          Registrada por: {entry.userName}
                          {entry.voidReason ? ` · Motivo anulación: ${entry.voidReason}` : ""}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {entry.status === "BORRADOR" && (
                          <Button
                            size="sm"
                            className="h-7 gap-1 px-2.5 text-xs"
                            disabled={saving}
                            onClick={() => handlePostDraft(entry)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Contabilizar
                          </Button>
                        )}
                        {entry.status === "CONTABILIZADA" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2.5 text-xs"
                            onClick={() => {
                              setReverseTarget(entry);
                              setReversalDate(defaultDateIso);
                              setReversalReason("");
                            }}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Revertir
                          </Button>
                        )}
                        {entry.status !== "ANULADA" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-destructive"
                            onClick={() => {
                              setVoidTarget(entry);
                              setVoidReason("");
                            }}
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Anular
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="pt-0">
                    <div className="overflow-x-auto rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/40">
                            <TableHead className="w-24">Código</TableHead>
                            <TableHead>Cuenta contable</TableHead>
                            <TableHead>Detalle</TableHead>
                            <TableHead className="w-36 text-right">Debe (L)</TableHead>
                            <TableHead className="w-36 text-right">Haber (L)</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {entry.lines.map((line) => (
                            <TableRow key={line.id}>
                              <TableCell className="font-mono text-xs font-semibold">
                                {line.accountCode}
                              </TableCell>
                              <TableCell
                                className={`text-xs ${line.creditCents > 0 ? "pl-6" : "font-medium"}`}
                              >
                                {line.accountName}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {line.memo ?? "—"}
                              </TableCell>
                              <TableCell className="text-right text-xs font-medium tabular-nums">
                                {line.debitCents > 0 ? formatLempiras(line.debitCents) : "—"}
                              </TableCell>
                              <TableCell className="text-right text-xs font-medium tabular-nums">
                                {line.creditCents > 0 ? formatLempiras(line.creditCents) : "—"}
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="bg-muted/40 font-bold">
                            <TableCell colSpan={3} className="text-right text-xs">
                              SUMAS IGUALES
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(entry.totalDebitCents)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(entry.totalCreditCents)}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: PLAN DE CUENTAS Y MAYORIZACIÓN */}
        <TabsContent value="mayor" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="text-base">
                  Plan Contable NIIF PYMES y Saldos de Partidas Contabilizadas
                </CardTitle>
                <div className="flex flex-wrap items-center gap-3">
                  <Select
                    value={groupFilter}
                    onValueChange={(v) => setGroupFilter(v as "TODOS" | ChartAccountGroup)}
                  >
                    <SelectTrigger className="h-8 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Todos los grupos</SelectItem>
                      <SelectItem value="ACTIVO">1xxx · Activos</SelectItem>
                      <SelectItem value="PASIVO">2xxx · Pasivos</SelectItem>
                      <SelectItem value="PATRIMONIO">3xxx · Patrimonio</SelectItem>
                      <SelectItem value="INGRESO">4xxx · Ingresos</SelectItem>
                      <SelectItem value="COSTO_GASTO">5xxx · Costos y Gastos</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-1.5">
                    <Checkbox
                      id="only-activity-ledger"
                      checked={onlyWithActivity}
                      onCheckedChange={(v) => setOnlyWithActivity(v === true)}
                    />
                    <Label htmlFor="only-activity-ledger" className="text-xs font-normal">
                      Solo con movimiento
                    </Label>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Código</TableHead>
                      <TableHead>Cuenta contable</TableHead>
                      <TableHead>Grupo</TableHead>
                      <TableHead>Naturaleza</TableHead>
                      <TableHead className="text-right">Movs.</TableHead>
                      <TableHead className="text-right">Total Debe</TableHead>
                      <TableHead className="text-right">Total Haber</TableHead>
                      <TableHead className="text-right">Saldo neto</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLedger.map((acc) => (
                      <TableRow key={acc.code}>
                        <TableCell className="font-mono text-xs font-semibold">
                          {acc.code}
                        </TableCell>
                        <TableCell className="text-sm">{acc.name}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-[10px]">
                            {GROUP_LABELS[acc.group]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {acc.normalSide === "DEBIT" ? "Deudora" : "Acreedora"}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {acc.movementCount}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {acc.totalDebitCents > 0 ? formatLempiras(acc.totalDebitCents) : "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {acc.totalCreditCents > 0 ? formatLempiras(acc.totalCreditCents) : "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs font-bold tabular-nums">
                          {acc.naturalBalanceCents !== 0
                            ? formatLempiras(acc.naturalBalanceCents)
                            : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog Nueva Partida Contable */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nueva partida contable</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 text-sm">
            {/* Plantillas rápidas Honduras */}
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Plantillas rápidas
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {JOURNAL_ENTRY_TEMPLATES.map((tpl) => (
                  <Button
                    key={tpl.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => applyTemplate(tpl)}
                  >
                    {tpl.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Fecha *</Label>
                <Input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Tipo de partida *</Label>
                <Select
                  value={entryType}
                  onValueChange={(v) => setEntryType(v as JournalEntryType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DIARIO">Partida de Diario</SelectItem>
                    <SelectItem value="AJUSTE">Partida de Ajuste</SelectItem>
                    <SelectItem value="APERTURA">Partida de Apertura</SelectItem>
                    <SelectItem value="CIERRE">Partida de Cierre</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Referencia / Documento</Label>
                <Input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Ej. AJ-2026-12"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Concepto general *</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Provisión mensual de beneficios laborales"
              />
            </div>

            {/* Líneas de partida doble */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Líneas del asiento (Debe y Haber)
                </Label>
                <div className="flex items-center gap-2">
                  {liveTotals.diff !== 0 && !liveTotals.hasInvalid && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs"
                      onClick={autoBalanceLastLine}
                    >
                      <Scale className="h-3.5 w-3.5" />
                      Cuadrar última línea
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-xs"
                    onClick={addDraftLine}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar línea
                  </Button>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border p-3">
                <div className="hidden grid-cols-12 gap-2 text-[11px] font-semibold text-muted-foreground md:grid">
                  <div className="col-span-4">Cuenta contable</div>
                  <div className="col-span-3">Detalle línea</div>
                  <div className="col-span-2 text-right">Debe (L)</div>
                  <div className="col-span-2 text-right">Haber (L)</div>
                  <div className="col-span-1" />
                </div>

                {draftLines.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-1 gap-2 border-b pb-2 last:border-b-0 last:pb-0 md:grid-cols-12 md:items-center"
                  >
                    <div className="md:col-span-4">
                      <Select
                        value={row.accountCode}
                        onValueChange={(v) => updateDraftLine(row.key, { accountCode: v })}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {HONDURAS_CHART_OF_ACCOUNTS.map((acc) => (
                            <SelectItem key={acc.code} value={acc.code} className="text-xs">
                              {acc.code} · {acc.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="md:col-span-3">
                      <Input
                        className="h-8 text-xs"
                        value={row.memo}
                        onChange={(e) => updateDraftLine(row.key, { memo: e.target.value })}
                        placeholder="Detalle opcional"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <Input
                        className="h-8 text-right font-mono text-xs"
                        value={row.debitStr}
                        onChange={(e) =>
                          updateDraftLine(row.key, {
                            debitStr: e.target.value,
                            ...(e.target.value.trim() ? { creditStr: "" } : {}),
                          })
                        }
                        placeholder="0.00"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <Input
                        className="h-8 text-right font-mono text-xs"
                        value={row.creditStr}
                        onChange={(e) =>
                          updateDraftLine(row.key, {
                            creditStr: e.target.value,
                            ...(e.target.value.trim() ? { debitStr: "" } : {}),
                          })
                        }
                        placeholder="0.00"
                      />
                    </div>

                    <div className="flex justify-end md:col-span-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        disabled={draftLines.length <= 2}
                        onClick={() => removeDraftLine(row.key)}
                        aria-label="Eliminar línea"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Barra de cuadre en vivo */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-2.5 text-xs tabular-nums">
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    Total Debe: <strong>{formatLempiras(liveTotals.debit)}</strong>
                  </span>
                  <span>
                    Total Haber: <strong>{formatLempiras(liveTotals.credit)}</strong>
                  </span>
                  <span>
                    Diferencia:{" "}
                    <strong className={liveTotals.diff === 0 ? "text-emerald-700" : "text-red-700"}>
                      {formatLempiras(Math.abs(liveTotals.diff))}
                    </strong>
                  </span>
                </div>
                <Badge
                  variant="outline"
                  className={
                    liveTotals.isBalanced
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-red-300 bg-red-50 text-red-800"
                  }
                >
                  {liveTotals.isBalanced ? "CUADRADA (Debe = Haber)" : "DESCUADRADA"}
                </Badge>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="secondary"
              disabled={saving || liveTotals.hasInvalid}
              onClick={() => handleSaveEntry(false)}
            >
              Guardar borrador
            </Button>
            <Button
              disabled={saving || !liveTotals.isBalanced}
              onClick={() => handleSaveEntry(true)}
            >
              {saving ? "Contabilizando..." : "Contabilizar partida"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Revertir Partida */}
      <Dialog open={!!reverseTarget} onOpenChange={(o) => !o && setReverseTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Generar contra-partida de reversión</DialogTitle>
            <DialogDescription>
              {reverseTarget &&
                `${reverseTarget.entryNumber} · ${reverseTarget.description} (${formatLempiras(reverseTarget.totalDebitCents)})`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Fecha de la contra-partida *</Label>
              <Input
                type="date"
                value={reversalDate}
                onChange={(e) => setReversalDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Motivo de reversión *</Label>
              <Textarea
                rows={3}
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                placeholder="Ej. Corrección de período o cuenta contable"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReverseTarget(null)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleReverseEntry}>
              {saving ? "Revirtiendo..." : "Contabilizar reversión"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Anular Partida */}
      <Dialog open={!!voidTarget} onOpenChange={(o) => !o && setVoidTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Anular partida contable</DialogTitle>
            <DialogDescription>
              {voidTarget && `${voidTarget.entryNumber} · ${voidTarget.description}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Motivo de anulación *</Label>
              <Textarea
                rows={3}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Ej. Asiento duplicado"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidTarget(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={saving} onClick={handleVoidEntry}>
              {saving ? "Anulando..." : "Confirmar anulación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
