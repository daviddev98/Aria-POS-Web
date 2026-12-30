"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Ban,
  Banknote,
  CheckCircle2,
  Clock,
  Download,
  Landmark,
  Plus,
  Scale,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import {
  createBankAccountAction,
  recordBankTransactionAction,
  saveBankReconciliationAction,
  toggleBankAccountActiveAction,
  toggleBankTransactionReconciledAction,
  transferBetweenBankAccountsAction,
  voidBankTransactionAction,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  BANK_ACCOUNT_TYPE_LABELS,
  BANK_CATEGORY_LIST,
  BANK_CATEGORY_POLICIES,
  BANK_INSTRUMENT_LABELS,
  BankAccountType,
  BankLedgerSummary,
  BankPaymentInstrument,
  BanksOverviewSummary,
  BankTransactionCategory,
  BankTransactionDirection,
  calculateBankReconciliation,
  EvaluatedBankTransaction,
  HONDURAS_BANKS,
} from "@/domain/accounting/banking";
import { formatHondurasDate } from "@/domain/sar/dates";
import { formatLempiras, lempirasToCents } from "@/domain/sar/money";

interface SavedReconciliationItem {
  id: string;
  cutoffDate: string;
  bookBalanceCents: number;
  statementBalanceCents: number;
  depositsInTransitCents: number;
  checksInTransitCents: number;
  adjustedBankBalanceCents: number;
  differenceCents: number;
  status: string;
  notes: string | null;
  userName: string;
  createdAtIso: string;
}

interface BankAccountViewItem {
  id: string;
  accountCode: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  accountType: BankAccountType;
  currency: string;
  openingBalanceCents: number;
  openingDate: string;
  isDefault: boolean;
  isActive: boolean;
  notes: string | null;
  ledger: BankLedgerSummary;
  reconciliations: SavedReconciliationItem[];
}

export function BanksView({
  defaultDateIso,
  accounts,
  overview,
  openCashSessionId,
}: {
  defaultDateIso: string;
  accounts: BankAccountViewItem[];
  overview: BanksOverviewSummary;
  openCashSessionId: string | null;
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [selectedAccountId, setSelectedAccountId] = useState<string>(accounts[0]?.id ?? "");
  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null,
    [accounts, selectedAccountId],
  );
  const activeAccounts = useMemo(() => accounts.filter((a) => a.isActive), [accounts]);

  // Filtros del libro auxiliar
  const [search, setSearch] = useState("");
  const [directionFilter, setDirectionFilter] = useState<"TODOS" | BankTransactionDirection>(
    "TODOS",
  );
  const [reconciledFilter, setReconciledFilter] = useState<"TODOS" | "CONCILIADO" | "EN_TRANSITO">(
    "TODOS",
  );
  const [showVoided, setShowVoided] = useState(false);

  // Modal nueva cuenta bancaria
  const [createAccOpen, setCreateAccOpen] = useState(false);
  const [accCode, setAccCode] = useState(() => `1102-0${accounts.length + 1}`);
  const [accBankName, setAccBankName] = useState<string>(HONDURAS_BANKS[0]);
  const [accName, setAccName] = useState("");
  const [accNumber, setAccNumber] = useState("");
  const [accType, setAccType] = useState<BankAccountType>("CHEQUES");
  const [accOpeningStr, setAccOpeningStr] = useState("0.00");
  const [accOpeningDate, setAccOpeningDate] = useState(defaultDateIso);
  const [accIsDefault, setAccIsDefault] = useState(false);
  const [accNotes, setAccNotes] = useState("");

  // Modal nuevo movimiento bancario
  const [txOpen, setTxOpen] = useState(false);
  const [txAccountId, setTxAccountId] = useState<string>(activeAccount?.id ?? "");
  const [txDate, setTxDate] = useState(defaultDateIso);
  const [txDirection, setTxDirection] = useState<BankTransactionDirection>("INGRESO");
  const [txCategory, setTxCategory] = useState<BankTransactionCategory>("DEPOSITO_CAJA");
  const [txInstrument, setTxInstrument] = useState<BankPaymentInstrument>("DEPOSITO");
  const [txReference, setTxReference] = useState("");
  const [txCounterparty, setTxCounterparty] = useState("");
  const [txDescription, setTxDescription] = useState("");
  const [txAmountStr, setTxAmountStr] = useState("");
  const [txReconciled, setTxReconciled] = useState(false);
  const [txSyncCash, setTxSyncCash] = useState(true);

  // Modal traspaso entre cuentas propias
  const [transferOpen, setTransferOpen] = useState(false);
  const [fromAccId, setFromAccId] = useState<string>(activeAccounts[0]?.id ?? "");
  const [toAccId, setToAccId] = useState<string>(activeAccounts[1]?.id ?? "");
  const [trfDate, setTrfDate] = useState(defaultDateIso);
  const [trfAmountStr, setTrfAmountStr] = useState("");
  const [trfReference, setTrfReference] = useState("");
  const [trfDescription, setTrfDescription] = useState("Traspaso entre cuentas bancarias propias");
  const [trfReconciled, setTrfReconciled] = useState(false);

  // Modal anulación de movimiento
  const [voidTarget, setVoidTarget] = useState<EvaluatedBankTransaction | null>(null);
  const [voidReason, setVoidReason] = useState("");

  // Hoja de Conciliación Bancaria
  const [reconCutoffDate, setReconCutoffDate] = useState(defaultDateIso);
  const [reconStatementStr, setReconStatementStr] = useState<string>(() =>
    activeAccount ? (activeAccount.ledger.reconciledBalanceCents / 100).toFixed(2) : "0.00",
  );
  const [reconNotes, setReconNotes] = useState("");

  const [saving, setSaving] = useState(false);

  const selectableCategories = useMemo(
    () =>
      BANK_CATEGORY_LIST.filter(
        (c) =>
          c.direction === txDirection &&
          c.category !== "TRANSFERENCIA_ENTRADA" &&
          c.category !== "TRANSFERENCIA_SALIDA",
      ),
    [txDirection],
  );

  const selectedCategoryPolicy = BANK_CATEGORY_POLICIES[txCategory];

  const handleSelectAccount = (account: BankAccountViewItem) => {
    setSelectedAccountId(account.id);
    setReconStatementStr((account.ledger.reconciledBalanceCents / 100).toFixed(2));
  };

  const handleDirectionChange = (nextDir: BankTransactionDirection) => {
    setTxDirection(nextDir);
    if (nextDir === "INGRESO") {
      setTxCategory("DEPOSITO_CAJA");
      setTxInstrument("DEPOSITO");
    } else {
      setTxCategory("PAGO_PROVEEDOR");
      setTxInstrument("TRANSFERENCIA");
    }
  };

  const openNewTxModal = () => {
    setTxAccountId(activeAccount?.id ?? activeAccounts[0]?.id ?? "");
    setTxDate(defaultDateIso);
    setTxDirection("INGRESO");
    setTxCategory("DEPOSITO_CAJA");
    setTxInstrument("DEPOSITO");
    setTxReference("");
    setTxCounterparty("");
    setTxDescription("");
    setTxAmountStr("");
    setTxReconciled(false);
    setTxSyncCash(Boolean(openCashSessionId));
    setTxOpen(true);
  };

  const openTransferModal = () => {
    setFromAccId(activeAccount?.isActive ? activeAccount.id : (activeAccounts[0]?.id ?? ""));
    const other = activeAccounts.find((a) => a.id !== (activeAccount?.id ?? activeAccounts[0]?.id));
    setToAccId(other?.id ?? "");
    setTrfDate(defaultDateIso);
    setTrfAmountStr("");
    setTrfReference("");
    setTrfDescription("Traspaso entre cuentas bancarias propias");
    setTrfReconciled(false);
    setTransferOpen(true);
  };

  // Filas filtradas del libro auxiliar (más recientes arriba para lectura operativa)
  const filteredRows = useMemo(() => {
    if (!activeAccount) return [];
    const q = search.trim().toLowerCase();
    return [...activeAccount.ledger.rows]
      .reverse()
      .filter((row) => {
        if (!showVoided && row.status === "ANULADA") return false;
        if (directionFilter !== "TODOS" && row.direction !== directionFilter) return false;
        if (reconciledFilter === "CONCILIADO" && (!row.isReconciled || row.status === "ANULADA")) {
          return false;
        }
        if (reconciledFilter === "EN_TRANSITO" && (row.isReconciled || row.status === "ANULADA")) {
          return false;
        }
        if (q.length > 0) {
          const hay =
            `${row.description} ${row.reference ?? ""} ${row.counterparty ?? ""} ${BANK_CATEGORY_POLICIES[row.category].label} ${row.accountingEntrySummary}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [activeAccount, search, directionFilter, reconciledFilter, showVoided]);

  // Cálculo en vivo de conciliación bancaria
  const liveReconciliation = useMemo(() => {
    if (!activeAccount) return null;
    let stmtCents = 0;
    try {
      const cleaned = reconStatementStr.trim();
      if (cleaned.startsWith("-")) {
        stmtCents = -lempirasToCents(cleaned.slice(1));
      } else {
        stmtCents = cleaned ? lempirasToCents(cleaned) : 0;
      }
    } catch {
      return null;
    }

    return calculateBankReconciliation({
      openingBalanceCents: activeAccount.openingBalanceCents,
      transactions: activeAccount.ledger.rows,
      statementBalanceCents: stmtCents,
      cutoffDateIso: reconCutoffDate,
      bankAccountCode: activeAccount.accountCode,
    });
  }, [activeAccount, reconStatementStr, reconCutoffDate]);

  const unreconciledRows = useMemo(() => {
    if (!activeAccount) return [];
    return activeAccount.ledger.rows.filter(
      (r) => r.status === "ACTIVA" && !r.isReconciled && r.transactionDate <= reconCutoffDate,
    );
  }, [activeAccount, reconCutoffDate]);

  const handleCreateAccount = async () => {
    let openingBalanceCents = 0;
    try {
      openingBalanceCents = accOpeningStr.trim() ? lempirasToCents(accOpeningStr) : 0;
    } catch {
      toast.error("Saldo inicial inválido.");
      return;
    }

    setSaving(true);
    const res = await createBankAccountAction({
      userId: activeUser.id,
      accountCode: accCode,
      bankName: accBankName,
      accountName: accName,
      accountNumber: accNumber,
      accountType: accType,
      openingBalanceCents,
      openingDate: accOpeningDate,
      isDefault: accIsDefault,
      notes: accNotes.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Cuenta bancaria ${res.data.accountCode} creada.`);
    setCreateAccOpen(false);
    setAccCode(`1102-0${accounts.length + 2}`);
    setAccName("");
    setAccNumber("");
    setAccOpeningStr("0.00");
    setAccNotes("");
    setSelectedAccountId(res.data.id);
    router.refresh();
  };

  const handleRecordTx = async () => {
    let amountCents = 0;
    try {
      amountCents = lempirasToCents(txAmountStr);
    } catch {
      toast.error("Monto del movimiento inválido.");
      return;
    }

    const canSyncCash =
      Boolean(openCashSessionId) &&
      (txCategory === "DEPOSITO_CAJA" || txCategory === "RETIRO_A_CAJA");

    setSaving(true);
    const res = await recordBankTransactionAction({
      bankAccountId: txAccountId,
      userId: activeUser.id,
      transactionDate: txDate,
      direction: txDirection,
      category: txCategory,
      paymentInstrument: txInstrument,
      reference: txReference.trim() || null,
      counterparty: txCounterparty.trim() || null,
      description: txDescription,
      amountCents,
      isReconciled: txReconciled,
      syncCashSessionId: canSyncCash && txSyncCash ? openCashSessionId : null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Movimiento bancario registrado.");
    setTxOpen(false);
    router.refresh();
  };

  const handleTransfer = async () => {
    let amountCents = 0;
    try {
      amountCents = lempirasToCents(trfAmountStr);
    } catch {
      toast.error("Monto de traspaso inválido.");
      return;
    }

    setSaving(true);
    const res = await transferBetweenBankAccountsAction({
      fromBankAccountId: fromAccId,
      toBankAccountId: toAccId,
      userId: activeUser.id,
      transactionDate: trfDate,
      amountCents,
      reference: trfReference.trim() || null,
      description: trfDescription,
      isReconciled: trfReconciled,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Traspaso ${res.data.transferGroupId} contabilizado en ambas cuentas.`);
    setTransferOpen(false);
    router.refresh();
  };

  const handleToggleReconciled = async (tx: EvaluatedBankTransaction) => {
    const res = await toggleBankTransactionReconciledAction({
      transactionId: tx.id,
      userId: activeUser.id,
      isReconciled: !tx.isReconciled,
      reconciledDate: !tx.isReconciled ? reconCutoffDate : null,
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.data.isReconciled ? "Movimiento marcado como conciliado." : "Movimiento marcado en tránsito.",
    );
    router.refresh();
  };

  const handleVoidTx = async () => {
    if (!voidTarget) return;
    setSaving(true);
    const res = await voidBankTransactionAction({
      transactionId: voidTarget.id,
      userId: activeUser.id,
      reason: voidReason,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Movimiento anulado con registro en auditoría.");
    setVoidTarget(null);
    setVoidReason("");
    router.refresh();
  };

  const handleToggleAccountActive = async (acc: BankAccountViewItem) => {
    const res = await toggleBankAccountActiveAction({
      bankAccountId: acc.id,
      userId: activeUser.id,
      isActive: !acc.isActive,
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.data.isActive ? "Cuenta bancaria reactivada." : "Cuenta bancaria desactivada.");
    router.refresh();
  };

  const handleSaveReconciliation = async () => {
    if (!activeAccount || !liveReconciliation) {
      toast.error("Verifique el saldo del estado de cuenta.");
      return;
    }

    setSaving(true);
    const res = await saveBankReconciliationAction({
      bankAccountId: activeAccount.id,
      userId: activeUser.id,
      cutoffDate: reconCutoffDate,
      statementBalanceCents: liveReconciliation.statementBalanceCents,
      notes: reconNotes.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(
      res.data.status === "CONCILIADA"
        ? "Conciliación bancaria guardada y cuadrada."
        : "Conciliación guardada con diferencia registrada.",
    );
    setReconNotes("");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Encabezado y acciones */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Gestión de Bancos</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
            <a
              href={
                activeAccount
                  ? `/api/exports/banks?accountId=${activeAccount.id}`
                  : "/api/exports/banks"
              }
            >
              <Download className="h-3.5 w-3.5" />
              CSV Libro Bancos
            </a>
          </Button>
          {activeAccounts.length >= 2 && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={openTransferModal}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Traspaso
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => setCreateAccOpen(true)}
          >
            <Landmark className="h-3.5 w-3.5" />
            Nueva cuenta
          </Button>
          <Button
            size="sm"
            className="gap-1.5 text-xs"
            disabled={activeAccounts.length === 0}
            onClick={openNewTxModal}
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo movimiento
          </Button>
        </div>
      </div>

      {/* KPIs Consolidados (Cuenta Contable 1102) */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="bancos-kpis">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Saldo total en bancos (1102)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-primary">
              {formatLempiras(overview.totalBookBalanceCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {overview.activeAccountsCount} cuenta(s) activa(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Saldo conciliado
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-emerald-700">
              {formatLempiras(overview.totalReconciledBalanceCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Confirmado en estados de cuenta</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Depósitos en tránsito (+)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-sky-700">
              {formatLempiras(overview.totalDepositsInTransitCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Ingresos pendientes de compensar</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Cheques / débitos en tránsito (-)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-amber-700">
              {formatLempiras(overview.totalChecksInTransitCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {overview.totalUnreconciledCount} partida(s) sin conciliar
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tarjetas de Cuentas Bancarias */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-tour="bancos-accounts">
        {accounts.map((acc) => {
          const isSelected = activeAccount?.id === acc.id;
          return (
            <Card
              key={acc.id}
              onClick={() => handleSelectAccount(acc)}
              className={`cursor-pointer transition-all ${
                isSelected
                  ? "border-primary ring-2 ring-primary/20"
                  : "hover:border-muted-foreground/40"
              } ${!acc.isActive ? "opacity-65" : ""}`}
            >
              <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {acc.accountCode}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {BANK_ACCOUNT_TYPE_LABELS[acc.accountType]}
                    </Badge>
                    {acc.isDefault && (
                      <Badge className="bg-emerald-600 text-[10px] hover:bg-emerald-600">
                        Principal
                      </Badge>
                    )}
                    {!acc.isActive && (
                      <Badge variant="destructive" className="text-[10px]">
                        Inactiva
                      </Badge>
                    )}
                  </div>
                  <CardTitle className="mt-2 truncate text-sm">{acc.bankName}</CardTitle>
                  <p className="truncate text-xs text-muted-foreground">
                    {acc.accountName} · #{acc.accountNumber}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-[11px]"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleAccountActive(acc);
                  }}
                >
                  {acc.isActive ? "Desactivar" : "Reactivar"}
                </Button>
              </CardHeader>
              <CardContent className="space-y-1.5 pt-0">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-muted-foreground">Saldo libros</span>
                  <span className="text-lg font-bold tabular-nums">
                    {formatLempiras(acc.ledger.bookBalanceCents)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Conciliado: {formatLempiras(acc.ledger.reconciledBalanceCents)}</span>
                  <span
                    className={
                      acc.ledger.unreconciledCount > 0
                        ? "font-medium text-amber-700"
                        : "text-emerald-700"
                    }
                  >
                    {acc.ledger.unreconciledCount > 0
                      ? `${acc.ledger.unreconciledCount} en tránsito`
                      : "Al día"}
                  </span>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Contenido de la cuenta bancaria seleccionada */}
      {activeAccount && (
        <Tabs defaultValue="libro" className="space-y-4" data-tour="bancos-tabs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList>
              <TabsTrigger value="libro" className="gap-1.5">
                <Banknote className="h-4 w-4" />
                Libro Auxiliar ({activeAccount.accountCode})
              </TabsTrigger>
              <TabsTrigger value="conciliacion" className="gap-1.5">
                <Scale className="h-4 w-4" />
                Conciliación Bancaria
                {activeAccount.ledger.unreconciledCount > 0 && (
                  <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                    {activeAccount.ledger.unreconciledCount}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>

            <div className="text-xs text-muted-foreground">
              Saldo inicial ({formatHondurasDate(activeAccount.openingDate)}):{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {formatLempiras(activeAccount.openingBalanceCents)}
              </span>
            </div>
          </div>

          {/* TAB 1: LIBRO AUXILIAR DE BANCOS */}
          <TabsContent value="libro" className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <CardTitle className="text-base">
                    {activeAccount.bankName} — {activeAccount.accountName}
                  </CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Buscar ref., contraparte..."
                        className="h-8 w-52 pl-8 text-xs"
                      />
                    </div>
                    <Select
                      value={directionFilter}
                      onValueChange={(v) =>
                        setDirectionFilter(v as "TODOS" | BankTransactionDirection)
                      }
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="TODOS">Todos</SelectItem>
                        <SelectItem value="INGRESO">Ingresos (Debe)</SelectItem>
                        <SelectItem value="EGRESO">Egresos (Haber)</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={reconciledFilter}
                      onValueChange={(v) =>
                        setReconciledFilter(v as "TODOS" | "CONCILIADO" | "EN_TRANSITO")
                      }
                    >
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="TODOS">Toda conciliación</SelectItem>
                        <SelectItem value="CONCILIADO">Conciliados</SelectItem>
                        <SelectItem value="EN_TRANSITO">En tránsito</SelectItem>
                      </SelectContent>
                    </Select>
                    <div className="flex items-center gap-1.5 pl-1">
                      <Checkbox
                        id="show-voided-bank"
                        checked={showVoided}
                        onCheckedChange={(v) => setShowVoided(v === true)}
                      />
                      <Label htmlFor="show-voided-bank" className="text-xs font-normal">
                        Ver anulados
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
                        <TableHead>Fecha</TableHead>
                        <TableHead>Concepto y documento</TableHead>
                        <TableHead>Partida doble</TableHead>
                        <TableHead className="text-right">Ingreso (Debe)</TableHead>
                        <TableHead className="text-right">Egreso (Haber)</TableHead>
                        <TableHead className="text-right">Saldo libros</TableHead>
                        <TableHead>Conciliación</TableHead>
                        <TableHead className="text-right">Acción</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredRows.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={8}
                            className="py-8 text-center text-sm text-muted-foreground"
                          >
                            No hay movimientos bancarios con los filtros actuales.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredRows.map((row) => {
                          const policy = BANK_CATEGORY_POLICIES[row.category];
                          const isVoided = row.status === "ANULADA";
                          return (
                            <TableRow key={row.id} className={isVoided ? "opacity-55" : undefined}>
                              <TableCell className="whitespace-nowrap text-xs">
                                {formatHondurasDate(row.transactionDate)}
                              </TableCell>
                              <TableCell className="max-w-xs">
                                <div className="flex items-center gap-1.5">
                                  {row.direction === "INGRESO" ? (
                                    <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                  ) : (
                                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                                  )}
                                  <span
                                    className={`truncate text-sm font-medium ${isVoided ? "line-through" : ""}`}
                                  >
                                    {row.description}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {BANK_INSTRUMENT_LABELS[row.paymentInstrument]}
                                  {row.reference ? ` · Ref: ${row.reference}` : ""}
                                  {row.counterparty ? ` · ${row.counterparty}` : ""}
                                </p>
                              </TableCell>
                              <TableCell>
                                <p className="text-xs font-medium">{policy.label}</p>
                                <p className="font-mono text-[11px] text-muted-foreground">
                                  {row.accountingEntrySummary}
                                </p>
                              </TableCell>
                              <TableCell className="text-right text-xs font-semibold tabular-nums text-emerald-700">
                                {row.debitCents > 0 ? formatLempiras(row.debitCents) : "—"}
                              </TableCell>
                              <TableCell className="text-right text-xs font-semibold tabular-nums text-rose-700">
                                {row.creditCents > 0 ? formatLempiras(row.creditCents) : "—"}
                              </TableCell>
                              <TableCell className="text-right text-xs font-bold tabular-nums">
                                {formatLempiras(row.runningBalanceCents)}
                              </TableCell>
                              <TableCell>
                                {isVoided ? (
                                  <Badge variant="destructive" className="text-[10px]">
                                    ANULADA
                                  </Badge>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className={`h-7 gap-1 px-2 text-[11px] ${
                                      row.isReconciled
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                        : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                    }`}
                                    onClick={() => handleToggleReconciled(row)}
                                  >
                                    {row.isReconciled ? (
                                      <>
                                        <CheckCircle2 className="h-3 w-3" />
                                        Conciliado
                                      </>
                                    ) : (
                                      <>
                                        <Clock className="h-3 w-3" />
                                        En tránsito
                                      </>
                                    )}
                                  </Button>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                {!isVoided && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-destructive"
                                    onClick={() => {
                                      setVoidTarget(row);
                                      setVoidReason("");
                                    }}
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                    Anular
                                  </Button>
                                )}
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
          </TabsContent>

          {/* TAB 2: CONCILIACIÓN BANCARIA */}
          <TabsContent value="conciliacion" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Hoja de trabajo contable */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <CardTitle className="text-base">
                    Hoja de Conciliación — {activeAccount.accountCode}
                  </CardTitle>
                  {liveReconciliation && (
                    <Badge
                      variant="outline"
                      className={
                        liveReconciliation.isBalanced
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-red-300 bg-red-50 text-red-800"
                      }
                    >
                      {liveReconciliation.isBalanced ? "CONCILIADA" : "CON DIFERENCIA"}
                    </Badge>
                  )}
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Fecha de corte</Label>
                      <Input
                        type="date"
                        value={reconCutoffDate}
                        onChange={(e) => setReconCutoffDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Saldo según estado de cuenta (L)</Label>
                      <Input
                        value={reconStatementStr}
                        onChange={(e) => setReconStatementStr(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                  </div>

                  {liveReconciliation && (
                    <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3.5 text-sm tabular-nums">
                      <div className="flex items-center justify-between">
                        <span>Saldo según estado de cuenta del banco</span>
                        <span className="font-semibold">
                          {formatLempiras(liveReconciliation.statementBalanceCents)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-sky-700">
                        <span>(+) Depósitos en tránsito</span>
                        <span>{formatLempiras(liveReconciliation.depositsInTransitCents)}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-amber-700">
                        <span>(-) Cheques y cargos en tránsito</span>
                        <span>-{formatLempiras(liveReconciliation.checksInTransitCents)}</span>
                      </div>
                      <Separator className="my-1.5" />
                      <div className="flex items-center justify-between font-bold">
                        <span>(=) Saldo bancario ajustado</span>
                        <span>{formatLempiras(liveReconciliation.adjustedBankBalanceCents)}</span>
                      </div>
                      <div className="flex items-center justify-between font-bold text-primary">
                        <span>Saldo según libros ({activeAccount.accountCode})</span>
                        <span>{formatLempiras(liveReconciliation.bookBalanceCents)}</span>
                      </div>
                      <Separator className="my-1.5" />
                      <div
                        className={`flex items-center justify-between rounded px-2 py-1 font-bold ${
                          liveReconciliation.isBalanced
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-800"
                        }`}
                      >
                        <span>Diferencia por conciliar</span>
                        <span>{formatLempiras(liveReconciliation.differenceCents)}</span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label className="text-xs">Observaciones de conciliación</Label>
                    <Input
                      value={reconNotes}
                      onChange={(e) => setReconNotes(e.target.value)}
                      placeholder="Ej. Cierre mensual verificado con estado de cuenta"
                    />
                  </div>

                  <Button
                    className="w-full gap-1.5"
                    disabled={saving || !liveReconciliation}
                    onClick={handleSaveReconciliation}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {saving ? "Guardando..." : "Guardar cierre de conciliación"}
                  </Button>
                </CardContent>
              </Card>

              {/* Partidas en tránsito (pendientes de marcar) */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    Partidas en tránsito al {formatHondurasDate(reconCutoffDate)} (
                    {unreconciledRows.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {unreconciledRows.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-10 text-center text-sm text-muted-foreground">
                      <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-600" />
                      Todos los movimientos hasta el corte están conciliados.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {unreconciledRows.map((row) => (
                        <div
                          key={row.id}
                          className="flex items-center justify-between gap-3 rounded-lg border p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{row.description}</p>
                            <p className="text-muted-foreground">
                              {formatHondurasDate(row.transactionDate)} ·{" "}
                              {row.reference ?? BANK_INSTRUMENT_LABELS[row.paymentInstrument]}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`font-bold tabular-nums ${
                                row.direction === "INGRESO" ? "text-emerald-700" : "text-rose-700"
                              }`}
                            >
                              {row.direction === "INGRESO" ? "+" : "-"}
                              {formatLempiras(row.amountCents)}
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => handleToggleReconciled(row)}
                            >
                              Conciliar
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Historial de conciliaciones guardadas */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Historial de conciliaciones guardadas</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Corte</TableHead>
                        <TableHead className="text-right">Saldo libros</TableHead>
                        <TableHead className="text-right">Estado cuenta</TableHead>
                        <TableHead className="text-right">Dep. tránsito</TableHead>
                        <TableHead className="text-right">Cheques tránsito</TableHead>
                        <TableHead className="text-right">Diferencia</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Responsable</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activeAccount.reconciliations.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={8}
                            className="py-6 text-center text-sm text-muted-foreground"
                          >
                            Aún no hay conciliaciones guardadas para esta cuenta.
                          </TableCell>
                        </TableRow>
                      ) : (
                        activeAccount.reconciliations.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell className="text-xs font-medium">
                              {formatHondurasDate(r.cutoffDate)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(r.bookBalanceCents)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(r.statementBalanceCents)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums text-sky-700">
                              {formatLempiras(r.depositsInTransitCents)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums text-amber-700">
                              {formatLempiras(r.checksInTransitCents)}
                            </TableCell>
                            <TableCell className="text-right text-xs font-bold tabular-nums">
                              {formatLempiras(r.differenceCents)}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={
                                  r.status === "CONCILIADA"
                                    ? "border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700"
                                    : "border-red-300 bg-red-50 text-[10px] text-red-800"
                                }
                              >
                                {r.status === "CONCILIADA" ? "CONCILIADA" : "CON DIFERENCIA"}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {r.userName}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* Dialog Nueva Cuenta Bancaria */}
      <Dialog open={createAccOpen} onOpenChange={setCreateAccOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nueva cuenta bancaria (1102)</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Código contable *</Label>
                <Input
                  className="font-mono"
                  value={accCode}
                  onChange={(e) => setAccCode(e.target.value)}
                  placeholder="1102-04"
                />
              </div>
              <div className="space-y-1">
                <Label>Tipo de cuenta *</Label>
                <Select value={accType} onValueChange={(v) => setAccType(v as BankAccountType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CHEQUES">Cuenta de Cheques</SelectItem>
                    <SelectItem value="AHORRO">Cuenta de Ahorro</SelectItem>
                    <SelectItem value="PLANILLA">Cuenta de Planilla</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Institución bancaria *</Label>
                <Select value={accBankName} onValueChange={setAccBankName}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HONDURAS_BANKS.map((bank) => (
                      <SelectItem key={bank} value={bank}>
                        {bank}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Número de cuenta *</Label>
                <Input
                  className="font-mono"
                  value={accNumber}
                  onChange={(e) => setAccNumber(e.target.value)}
                  placeholder="7412-0099-01"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Nombre / alias contable *</Label>
              <Input
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="Ej. Cuenta Operativa Tegucigalpa"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Saldo inicial en libros (L)</Label>
                <Input value={accOpeningStr} onChange={(e) => setAccOpeningStr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Fecha de apertura *</Label>
                <Input
                  type="date"
                  value={accOpeningDate}
                  onChange={(e) => setAccOpeningDate(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="bank-is-default"
                checked={accIsDefault}
                onCheckedChange={(v) => setAccIsDefault(v === true)}
              />
              <Label htmlFor="bank-is-default" className="text-xs font-normal">
                Establecer como cuenta principal sugerida en CxC / CxP
              </Label>
            </div>

            <div className="space-y-1">
              <Label>Notas</Label>
              <Textarea
                rows={2}
                value={accNotes}
                onChange={(e) => setAccNotes(e.target.value)}
                placeholder="Opcional"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateAccOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCreateAccount}>
              {saving ? "Creando..." : "Crear cuenta"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Nuevo Movimiento Bancario */}
      <Dialog open={txOpen} onOpenChange={setTxOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Registrar movimiento bancario</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Cuenta bancaria *</Label>
                <Select value={txAccountId} onValueChange={setTxAccountId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {activeAccounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.accountCode} · {acc.bankName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Fecha *</Label>
                <Input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Tipo de movimiento *</Label>
                <Select
                  value={txDirection}
                  onValueChange={(v) => handleDirectionChange(v as BankTransactionDirection)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INGRESO">Ingreso (Debe 1102)</SelectItem>
                    <SelectItem value="EGRESO">Egreso (Haber 1102)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Instrumento *</Label>
                <Select
                  value={txInstrument}
                  onValueChange={(v) => setTxInstrument(v as BankPaymentInstrument)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DEPOSITO">Depósito</SelectItem>
                    <SelectItem value="TRANSFERENCIA">Transferencia ACH/LBTR</SelectItem>
                    <SelectItem value="CHEQUE">Cheque</SelectItem>
                    <SelectItem value="TARJETA_POS">Liquidación POS</SelectItem>
                    <SelectItem value="NOTA_DEBITO_BANCARIA">Nota de Débito Bancaria</SelectItem>
                    <SelectItem value="NOTA_CREDITO_BANCARIA">Nota de Crédito Bancaria</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Categoría contable *</Label>
              <Select
                value={txCategory}
                onValueChange={(v) => setTxCategory(v as BankTransactionCategory)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {selectableCategories.map((cat) => (
                    <SelectItem key={cat.category} value={cat.category}>
                      {cat.label} ({cat.counterpartAccountCode})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="font-mono text-[11px] text-muted-foreground">
                Asiento:{" "}
                {txDirection === "INGRESO"
                  ? `Debe 1102 Bancos / Haber ${selectedCategoryPolicy.counterpartLabel}`
                  : `Debe ${selectedCategoryPolicy.counterpartLabel} / Haber 1102 Bancos`}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Monto (L) *</Label>
                <Input
                  value={txAmountStr}
                  onChange={(e) => setTxAmountStr(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-1">
                <Label>Referencia / N.º Cheque</Label>
                <Input
                  value={txReference}
                  onChange={(e) => setTxReference(e.target.value)}
                  placeholder="Ej. DEP-4421 / CHQ-1405"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Beneficiario / Contraparte</Label>
              <Input
                value={txCounterparty}
                onChange={(e) => setTxCounterparty(e.target.value)}
                placeholder="Ej. Caja Principal, SAR, Proveedor..."
              />
            </div>

            <div className="space-y-1">
              <Label>Concepto contable *</Label>
              <Input
                value={txDescription}
                onChange={(e) => setTxDescription(e.target.value)}
                placeholder="Ej. Depósito de cierre de ventas del día"
              />
            </div>

            {openCashSessionId &&
              (txCategory === "DEPOSITO_CAJA" || txCategory === "RETIRO_A_CAJA") && (
                <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-2.5">
                  <Checkbox
                    id="tx-sync-cash"
                    checked={txSyncCash}
                    onCheckedChange={(v) => setTxSyncCash(v === true)}
                  />
                  <Label htmlFor="tx-sync-cash" className="text-xs font-normal">
                    {txCategory === "DEPOSITO_CAJA"
                      ? "Registrar retiro equivalente en el turno de caja abierto"
                      : "Registrar ingreso equivalente en el turno de caja abierto"}
                  </Label>
                </div>
              )}

            <div className="flex items-center gap-2">
              <Checkbox
                id="tx-reconciled"
                checked={txReconciled}
                onCheckedChange={(v) => setTxReconciled(v === true)}
              />
              <Label htmlFor="tx-reconciled" className="text-xs font-normal">
                Marcar como conciliado inmediatamente
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTxOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleRecordTx}>
              {saving ? "Registrando..." : "Guardar movimiento"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Traspaso entre Cuentas Propias */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Traspaso entre cuentas bancarias</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Cuenta origen (Haber) *</Label>
              <Select value={fromAccId} onValueChange={setFromAccId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {activeAccounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.accountCode} · {acc.bankName} ({formatLempiras(acc.ledger.bookBalanceCents)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Cuenta destino (Debe) *</Label>
              <Select value={toAccId} onValueChange={setToAccId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {activeAccounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.accountCode} · {acc.bankName} ({formatLempiras(acc.ledger.bookBalanceCents)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Monto (L) *</Label>
                <Input
                  value={trfAmountStr}
                  onChange={(e) => setTrfAmountStr(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-1">
                <Label>Fecha *</Label>
                <Input type="date" value={trfDate} onChange={(e) => setTrfDate(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Referencia ACH / comprobante</Label>
              <Input
                value={trfReference}
                onChange={(e) => setTrfReference(e.target.value)}
                placeholder="Ej. ACH-2026-091"
              />
            </div>

            <div className="space-y-1">
              <Label>Concepto *</Label>
              <Input
                value={trfDescription}
                onChange={(e) => setTrfDescription(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="trf-reconciled"
                checked={trfReconciled}
                onCheckedChange={(v) => setTrfReconciled(v === true)}
              />
              <Label htmlFor="trf-reconciled" className="text-xs font-normal">
                Marcar ambas partidas como conciliadas
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleTransfer}>
              {saving ? "Transfiriendo..." : "Registrar traspaso"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Anulación de Movimiento Bancario */}
      <Dialog open={!!voidTarget} onOpenChange={(o) => !o && setVoidTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Anular movimiento bancario</DialogTitle>
            <DialogDescription>
              {voidTarget &&
                `${formatHondurasDate(voidTarget.transactionDate)} · ${voidTarget.description} · ${formatLempiras(voidTarget.amountCents)}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Motivo de anulación *</Label>
              <Textarea
                rows={3}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Ej. Cheque dañado o transferencia rechazada por el banco"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidTarget(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={saving} onClick={handleVoidTx}>
              {saving ? "Anulando..." : "Confirmar anulación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
