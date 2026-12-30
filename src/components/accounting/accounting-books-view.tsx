"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookMarked,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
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
import {
  ACCOUNTING_BOOK_SOURCE_LABELS,
  AccountingBookSource,
  AccountingBooksResult,
} from "@/domain/accounting/accounting-books";
import { ChartAccountGroup } from "@/domain/accounting/journal-entries";
import { formatHondurasDate } from "@/domain/sar/dates";
import { formatLempiras } from "@/domain/sar/money";

const MONTHS = [
  { value: 1, label: "Enero" },
  { value: 2, label: "Febrero" },
  { value: 3, label: "Marzo" },
  { value: 4, label: "Abril" },
  { value: 5, label: "Mayo" },
  { value: 6, label: "Junio" },
  { value: 7, label: "Julio" },
  { value: 8, label: "Agosto" },
  { value: 9, label: "Septiembre" },
  { value: 10, label: "Octubre" },
  { value: 11, label: "Noviembre" },
  { value: 12, label: "Diciembre" },
];

const GROUP_LABELS: Record<ChartAccountGroup, string> = {
  ACTIVO: "Activo",
  PASIVO: "Pasivo",
  PATRIMONIO: "Patrimonio",
  INGRESO: "Ingreso",
  COSTO_GASTO: "Costo / Gasto",
};

interface AccountingBooksViewData {
  company: {
    legalName: string;
    tradeName: string;
    rtn: string;
    headquartersAddress: string;
  };
  period: {
    year: number;
    month: number;
    scope: "MONTH" | "YEAR";
    sourceFilter: "ALL" | "MANUAL" | "OPERATIONAL";
    periodStartIso: string;
    periodEndIso: string;
    periodStartFormatted: string;
    periodEndFormatted: string;
    periodLabel: string;
  };
  books: AccountingBooksResult;
}

type PrintSelection = "diario" | "mayor" | "ambos";

export function AccountingBooksView({ data }: { data: AccountingBooksViewData }) {
  const router = useRouter();
  const { company, period, books } = data;
  const years = [period.year - 1, period.year, period.year + 1];

  const [activeTab, setActiveTab] = useState<"diario" | "mayor">("diario");
  const [printMode, setPrintMode] = useState<PrintSelection>("diario");

  // Filtros en pantalla del Libro Diario
  const [journalSearch, setJournalSearch] = useState("");
  const [entrySourceFilter, setEntrySourceFilter] = useState<"TODOS" | AccountingBookSource>(
    "TODOS",
  );

  // Filtros en pantalla del Libro Mayor
  const [selectedAccountCode, setSelectedAccountCode] = useState<string>("ALL_ACTIVE");

  const navigate = (
    nextYear: number,
    nextMonth: number,
    nextScope: "MONTH" | "YEAR",
    nextSource: "ALL" | "MANUAL" | "OPERATIONAL",
  ) => {
    router.push(
      `/libros-contables?year=${nextYear}&month=${nextMonth}&scope=${nextScope}&source=${nextSource}`,
    );
  };

  const triggerPrint = (mode: PrintSelection) => {
    setPrintMode(mode);
    // Esperar un ciclo de render antes de invocar window.print()
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
      }, 60);
    });
  };

  const filteredJournalEntries = useMemo(() => {
    const q = journalSearch.trim().toLowerCase();
    return books.journal.entries.filter((entry) => {
      if (entrySourceFilter !== "TODOS" && entry.source !== entrySourceFilter) return false;
      if (q.length > 0) {
        const lineHay = entry.lines
          .map((l) => `${l.accountCode} ${l.accountName} ${l.memo ?? ""}`)
          .join(" ");
        const hay =
          `${entry.seatCode} ${entry.reference} ${entry.description} ${entry.sourceLabel} ${lineHay}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [books.journal.entries, journalSearch, entrySourceFilter]);

  const activeLedgerAccounts = useMemo(
    () =>
      books.ledger.accounts.filter((a) => a.movements.length > 0 || a.openingBalanceCents !== 0),
    [books.ledger.accounts],
  );

  const visibleLedgerAccounts = useMemo(() => {
    if (selectedAccountCode === "ALL_ACTIVE") return activeLedgerAccounts;
    if (selectedAccountCode === "ALL_CATALOG") return books.ledger.accounts;
    return books.ledger.accounts.filter((a) => a.code === selectedAccountCode);
  }, [activeLedgerAccounts, books.ledger.accounts, selectedAccountCode]);

  const baseExportQuery = `year=${period.year}&month=${period.month}&scope=${period.scope}&source=${period.sourceFilter}`;
  const buildExcelHref = (book: "diario" | "mayor" | "ambos") => {
    const extra = new URLSearchParams();
    if (entrySourceFilter !== "TODOS") extra.set("entrySource", entrySourceFilter);
    if (journalSearch.trim()) extra.set("search", journalSearch.trim());
    if (selectedAccountCode !== "ALL_ACTIVE") extra.set("account", selectedAccountCode);
    const suffix = extra.toString();
    return `/api/exports/accounting-books?format=xlsx&book=${book}&${baseExportQuery}${suffix ? `&${suffix}` : ""}`;
  };
  const csvHref = `/api/exports/accounting-books?format=csv&book=${activeTab}&${baseExportQuery}`;

  const showJournalOnScreen = activeTab === "diario";
  const showLedgerOnScreen = activeTab === "mayor";
  const showJournalOnPrint = printMode === "diario" || printMode === "ambos";
  const showLedgerOnPrint = printMode === "mayor" || printMode === "ambos";

  return (
    <div className="space-y-6">
      {/* Encabezado y Controles (solo pantalla) */}
      <div className="no-print flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Libro Diario y Mayor</h1>
          <p className="text-xs text-muted-foreground">
            {company.legalName} · Código de Comercio de Honduras (Art. 430–442) · {period.periodLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-tour="libros-controls">
          <Select
            value={period.scope}
            onValueChange={(v) =>
              navigate(period.year, period.month, v as "MONTH" | "YEAR", period.sourceFilter)
            }
          >
            <SelectTrigger className="h-8 w-36 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="MONTH">Mensual</SelectItem>
              <SelectItem value="YEAR">Acumulado anual</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={String(period.month)}
            onValueChange={(v) =>
              navigate(period.year, Number.parseInt(v, 10), period.scope, period.sourceFilter)
            }
          >
            <SelectTrigger className="h-8 w-32 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONTHS.map((m) => (
                <SelectItem key={m.value} value={String(m.value)}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={String(period.year)}
            onValueChange={(v) =>
              navigate(Number.parseInt(v, 10), period.month, period.scope, period.sourceFilter)
            }
          >
            <SelectTrigger className="h-8 w-20 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={period.sourceFilter}
            onValueChange={(v) =>
              navigate(
                period.year,
                period.month,
                period.scope,
                v as "ALL" | "MANUAL" | "OPERATIONAL",
              )
            }
          >
            <SelectTrigger className="h-8 w-44 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Integrado (Todos)</SelectItem>
              <SelectItem value="OPERATIONAL">Solo operación</SelectItem>
              <SelectItem value="MANUAL">Solo partidas manuales</SelectItem>
            </SelectContent>
          </Select>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Exportar Excel (.xlsx)
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem asChild className="gap-2 text-xs">
                <a href={buildExcelHref("diario")}>
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  Excel Libro Diario (.xlsx)
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="gap-2 text-xs">
                <a href={buildExcelHref("mayor")}>
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  Excel Libro Mayor (.xlsx)
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="gap-2 text-xs font-medium">
                <a href={buildExcelHref("ambos")}>
                  <FileSpreadsheet className="h-3.5 w-3.5 text-primary" />
                  Excel Ambos (Diario + Mayor)
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="gap-2 text-xs text-muted-foreground">
                <a href={csvHref}>
                  <Download className="h-3.5 w-3.5" />
                  CSV {activeTab === "diario" ? "Libro Diario" : "Libro Mayor"}
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="h-8 gap-1.5 text-xs">
                <Printer className="h-3.5 w-3.5" />
                Imprimir / PDF
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onClick={() => triggerPrint("diario")}
                className="gap-2 text-xs"
              >
                <BookMarked className="h-3.5 w-3.5 text-primary" />
                Imprimir Libro Diario General
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => triggerPrint("mayor")}
                className="gap-2 text-xs"
              >
                <BookOpen className="h-3.5 w-3.5 text-primary" />
                Imprimir Libro Mayor General
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => triggerPrint("ambos")}
                className="gap-2 text-xs font-medium"
              >
                <Printer className="h-3.5 w-3.5 text-emerald-700" />
                Imprimir Ambos (Diario + Mayor)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* KPIs de Cuadre Contable (solo pantalla) */}
      <div className="no-print grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="libros-kpis">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Asientos en Libro Diario
            </CardTitle>
            {books.journal.isBalanced && (
              <Badge
                variant="outline"
                className="gap-1 border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700"
              >
                <CheckCircle2 className="h-3 w-3" />
                Cuadrado
              </Badge>
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{books.journal.entryCount}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {books.journal.lineCount} línea(s) de partida doble
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Sumas Debe (Período)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-primary">
              {formatLempiras(books.journal.totalDebitCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Cargos contabilizados</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Sumas Haber (Período)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-emerald-700">
              {formatLempiras(books.journal.totalCreditCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Abonos contabilizados</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Cuentas en Libro Mayor
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {books.ledger.activeAccountsCount} / {books.ledger.accounts.length}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Con saldo o movimiento</p>
          </CardContent>
        </Card>
      </div>

      {/* Selector de Libro en pantalla (no-print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3" data-tour="libros-tabs">
        <div className="inline-flex rounded-lg bg-muted p-1">
          <button
            type="button"
            onClick={() => setActiveTab("diario")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === "diario"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BookMarked className="h-4 w-4" />
            Libro Diario General ({books.journal.entryCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("mayor")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === "mayor"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Libro Mayor General ({books.ledger.activeAccountsCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
            <a href={buildExcelHref(activeTab)}>
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Excel {activeTab === "diario" ? "Libro Diario" : "Libro Mayor"}
            </a>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => triggerPrint(activeTab)}
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir {activeTab === "diario" ? "Libro Diario" : "Libro Mayor"}
          </Button>
        </div>
      </div>

      {/* ==================== SECCIÓN 1: LIBRO DIARIO GENERAL ==================== */}
      <section
        className={`print-letter space-y-4 ${showJournalOnScreen ? "block" : "hidden"} ${
          showJournalOnPrint ? "print:block" : "print:hidden"
        }`}
      >
        {/* Encabezado Legal para Impresión — Libro Diario */}
        <div className="hidden border-b-2 border-slate-900 pb-3 text-center print:block">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-600">
            Libro Contable Legal · Código de Comercio de Honduras (Art. 430–442)
          </p>
          <h2 className="mt-1 text-lg font-bold uppercase">{company.legalName}</h2>
          <p className="font-mono text-xs">RTN: {company.rtn}</p>
          <p className="mt-1 text-sm font-bold uppercase tracking-wide">LIBRO DIARIO GENERAL</p>
          <p className="text-xs">
            Período: {period.periodLabel} ({period.periodStartFormatted} al{" "}
            {period.periodEndFormatted}) · Expresado en Lempiras (L)
          </p>
        </div>

        {/* Filtros de pantalla del Libro Diario */}
        <Card className="no-print">
          <CardContent className="flex flex-wrap items-center gap-2 pt-4">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={journalSearch}
                onChange={(e) => setJournalSearch(e.target.value)}
                placeholder="Buscar asiento, cuenta, documento o concepto..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Select
              value={entrySourceFilter}
              onValueChange={(v) => setEntrySourceFilter(v as "TODOS" | AccountingBookSource)}
            >
              <SelectTrigger className="h-8 w-48 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos los orígenes</SelectItem>
                {(Object.keys(ACCOUNTING_BOOK_SOURCE_LABELS) as AccountingBookSource[]).map(
                  (src) => (
                    <SelectItem key={src} value={src}>
                      {ACCOUNTING_BOOK_SOURCE_LABELS[src]}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        {/* Tabla Formal del Libro Diario */}
        <Card className="print:border-none print:shadow-none">
          <CardHeader className="no-print flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">
              Registro Cronológico — {period.periodLabel}
            </CardTitle>
            <Badge
              variant="outline"
              className={
                books.journal.isBalanced
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-red-300 bg-red-50 text-red-800"
              }
            >
              {books.journal.isBalanced ? "Sumas iguales (Debe = Haber)" : "Descuadrado"}
            </Badge>
          </CardHeader>
          <CardContent className="print:p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50 print:border-b-2 print:border-slate-900">
                    <TableHead className="w-24 text-xs">Fecha</TableHead>
                    <TableHead className="w-24 text-xs">Código</TableHead>
                    <TableHead className="text-xs">Cuenta Contable / Concepto</TableHead>
                    <TableHead className="w-36 text-right text-xs">Debe (L)</TableHead>
                    <TableHead className="w-36 text-right text-xs">Haber (L)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredJournalEntries.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-10 text-center text-sm text-muted-foreground"
                      >
                        No hay asientos registrados en el período seleccionado.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredJournalEntries.map((entry) => (
                      <React.Fragment key={entry.id}>
                        {/* Cabecera de Asiento */}
                        <TableRow className="bg-muted/35 print:bg-slate-100">
                          <TableCell className="whitespace-nowrap font-mono text-xs font-bold">
                            {formatHondurasDate(entry.entryDate)}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-bold text-primary print:text-black">
                            {entry.seatCode}
                          </TableCell>
                          <TableCell colSpan={3} className="text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">{entry.description}</span>
                              <span className="font-mono text-[11px] text-muted-foreground print:text-slate-700">
                                Ref: {entry.reference}
                              </span>
                              <Badge variant="secondary" className="no-print text-[10px]">
                                {entry.sourceLabel}
                              </Badge>
                            </div>
                          </TableCell>
                        </TableRow>

                        {/* Líneas Debe / Haber */}
                        {entry.lines.map((line, idx) => (
                          <TableRow key={`${entry.id}-${idx}`}>
                            <TableCell />
                            <TableCell className="font-mono text-xs">{line.accountCode}</TableCell>
                            <TableCell
                              className={`text-xs ${line.creditCents > 0 ? "pl-8" : "font-medium"}`}
                            >
                              <span>{line.accountName}</span>
                              {line.memo && (
                                <span className="ml-2 text-[11px] text-muted-foreground print:text-slate-600">
                                  ({line.memo})
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {line.debitCents > 0 ? formatLempiras(line.debitCents) : ""}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {line.creditCents > 0 ? formatLempiras(line.creditCents) : ""}
                            </TableCell>
                          </TableRow>
                        ))}
                      </React.Fragment>
                    ))
                  )}

                  {/* Sumas Iguales del Libro Diario */}
                  <TableRow className="border-t-2 border-slate-900 bg-muted/60 font-bold print:bg-slate-100">
                    <TableCell colSpan={3} className="text-right text-xs uppercase">
                      SUMAS IGUALES LIBRO DIARIO ({books.journal.entryCount} asientos)
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(books.journal.totalDebitCents)}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatLempiras(books.journal.totalCreditCents)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* Firmas formales al imprimir Libro Diario */}
        {printMode === "diario" && (
          <div className="hidden pt-12 print:grid print:grid-cols-2 print:gap-12">
            <div className="border-t border-slate-900 pt-2 text-center text-xs">
              <p className="font-semibold">Representante Legal</p>
              <p className="text-slate-600">{company.legalName}</p>
            </div>
            <div className="border-t border-slate-900 pt-2 text-center text-xs">
              <p className="font-semibold">Contador Público Colegiado</p>
              <p className="text-slate-600">Colegio de Peritos Mercantiles y Contadores Públicos</p>
            </div>
          </div>
        )}
      </section>

      {/* ==================== SECCIÓN 2: LIBRO MAYOR GENERAL ==================== */}
      <section
        className={`print-letter space-y-4 ${showLedgerOnScreen ? "block" : "hidden"} ${
          showLedgerOnPrint ? "print:block" : "print:hidden"
        } ${printMode === "ambos" ? "print-page-break" : ""}`}
      >
        {/* Encabezado Legal para Impresión — Libro Mayor */}
        <div className="hidden border-b-2 border-slate-900 pb-3 text-center print:block">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-600">
            Libro Contable Legal · Código de Comercio de Honduras (Art. 430–442)
          </p>
          <h2 className="mt-1 text-lg font-bold uppercase">{company.legalName}</h2>
          <p className="font-mono text-xs">RTN: {company.rtn}</p>
          <p className="mt-1 text-sm font-bold uppercase tracking-wide">LIBRO MAYOR GENERAL</p>
          <p className="text-xs">
            Período: {period.periodLabel} ({period.periodStartFormatted} al{" "}
            {period.periodEndFormatted}) · Expresado en Lempiras (L)
          </p>
        </div>

        {/* Selector de cuenta para pantalla */}
        <Card className="no-print">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Cuenta a mostrar:</span>
              <Select value={selectedAccountCode} onValueChange={setSelectedAccountCode}>
                <SelectTrigger className="h-8 w-80 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL_ACTIVE">
                    Todas las cuentas activas ({activeLedgerAccounts.length})
                  </SelectItem>
                  <SelectItem value="ALL_CATALOG">
                    Todo el catálogo contable ({books.ledger.accounts.length})
                  </SelectItem>
                  {books.ledger.accounts.map((acc) => (
                    <SelectItem key={acc.code} value={acc.code}>
                      {acc.code} · {acc.name} ({acc.movements.length})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Badge
              variant="outline"
              className={
                books.ledger.isBalanced
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-red-300 bg-red-50 text-red-800"
              }
            >
              Mayor {books.ledger.isBalanced ? "cuadrado" : "descuadrado"} · Debe{" "}
              {formatLempiras(books.ledger.totalPeriodDebitCents)}
            </Badge>
          </CardContent>
        </Card>

        {/* Tarjetas / Folios de Mayor por cada Cuenta Contable */}
        <div className="space-y-4">
          {visibleLedgerAccounts.map((acc) => (
            <Card key={acc.code} className="print-avoid-break print:border print:shadow-none">
              <CardHeader className="flex flex-col gap-2 border-b bg-muted/30 py-3 sm:flex-row sm:items-center sm:justify-between print:bg-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-primary print:text-black">
                    {acc.code}
                  </span>
                  <CardTitle className="text-sm">{acc.name}</CardTitle>
                  <Badge variant="secondary" className="text-[10px]">
                    {GROUP_LABELS[acc.group]}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground print:text-slate-700">
                    ({acc.normalSide === "DEBIT" ? "Naturaleza Deudora" : "Naturaleza Acreedora"})
                  </span>
                </div>
                <div className="flex items-center gap-4 text-xs tabular-nums">
                  <span>
                    Saldo ant.: <strong>{formatLempiras(acc.openingBalanceCents)}</strong>
                  </span>
                  <span>
                    Saldo final:{" "}
                    <strong className="text-primary print:text-black">
                      {formatLempiras(acc.closingBalanceCents)}
                    </strong>
                  </span>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-24 text-xs">Fecha</TableHead>
                        <TableHead className="w-24 text-xs">Asiento</TableHead>
                        <TableHead className="w-32 text-xs">Referencia</TableHead>
                        <TableHead className="text-xs">Concepto / Detalle</TableHead>
                        <TableHead className="w-28 text-right text-xs">Debe (L)</TableHead>
                        <TableHead className="w-28 text-right text-xs">Haber (L)</TableHead>
                        <TableHead className="w-32 text-right text-xs">Saldo (L)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {/* Fila de Saldo Anterior */}
                      <TableRow className="bg-muted/15 text-xs italic text-muted-foreground print:text-slate-700">
                        <TableCell>{period.periodStartFormatted}</TableCell>
                        <TableCell className="font-mono">APERTURA</TableCell>
                        <TableCell>—</TableCell>
                        <TableCell>Saldo anterior al inicio del período</TableCell>
                        <TableCell className="text-right tabular-nums">—</TableCell>
                        <TableCell className="text-right tabular-nums">—</TableCell>
                        <TableCell className="text-right font-semibold not-italic tabular-nums text-foreground">
                          {formatLempiras(acc.openingBalanceCents)}
                        </TableCell>
                      </TableRow>

                      {acc.movements.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={7}
                            className="py-3 text-center text-xs text-muted-foreground"
                          >
                            Sin movimientos durante el período.
                          </TableCell>
                        </TableRow>
                      ) : (
                        acc.movements.map((mov, idx) => (
                          <TableRow key={`${acc.code}-${mov.entryId}-${idx}`}>
                            <TableCell className="whitespace-nowrap text-xs">
                              {formatHondurasDate(mov.entryDate)}
                            </TableCell>
                            <TableCell className="font-mono text-xs font-medium">
                              {mov.seatCode}
                            </TableCell>
                            <TableCell className="font-mono text-[11px] text-muted-foreground print:text-slate-700">
                              {mov.reference}
                            </TableCell>
                            <TableCell className="text-xs">
                              <span>{mov.description}</span>
                              {mov.memo && (
                                <span className="ml-1.5 text-[11px] text-muted-foreground print:text-slate-600">
                                  · {mov.memo}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {mov.debitCents > 0 ? formatLempiras(mov.debitCents) : "—"}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {mov.creditCents > 0 ? formatLempiras(mov.creditCents) : "—"}
                            </TableCell>
                            <TableCell className="text-right text-xs font-semibold tabular-nums">
                              {formatLempiras(mov.runningBalanceCents)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}

                      {/* Totales de la cuenta */}
                      <TableRow className="bg-muted/40 font-bold print:bg-slate-100">
                        <TableCell colSpan={4} className="text-right text-xs">
                          TOTALES DEL PERÍODO Y SALDO FINAL ({acc.code})
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatLempiras(acc.periodDebitCents)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatLempiras(acc.periodCreditCents)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatLempiras(acc.closingBalanceCents)}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Resumen de Sumas Iguales del Libro Mayor */}
        <Card className="border-t-2 border-slate-900 bg-muted/40 print:bg-slate-100">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs font-bold tabular-nums">
            <span>
              SUMAS IGUALES LIBRO MAYOR GENERAL ({books.ledger.activeAccountsCount} cuentas)
            </span>
            <div className="flex items-center gap-6">
              <span>DEBE: {formatLempiras(books.ledger.totalPeriodDebitCents)}</span>
              <span>HABER: {formatLempiras(books.ledger.totalPeriodCreditCents)}</span>
            </div>
          </CardContent>
        </Card>

        {/* Firmas formales al imprimir Libro Mayor o Ambos */}
        <div className="hidden pt-12 print:grid print:grid-cols-2 print:gap-12">
          <div className="border-t border-slate-900 pt-2 text-center text-xs">
            <p className="font-semibold">Representante Legal</p>
            <p className="text-slate-600">{company.legalName}</p>
          </div>
          <div className="border-t border-slate-900 pt-2 text-center text-xs">
            <p className="font-semibold">Contador Público Colegiado</p>
            <p className="text-slate-600">Colegio de Peritos Mercantiles y Contadores Públicos</p>
          </div>
        </div>
      </section>
    </div>
  );
}
