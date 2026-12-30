"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  Printer,
  Scale,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { updateAccountingConfigAction } from "@/app/actions/fiscal-actions";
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
import {
  BalanceSheetResult,
  IncomeStatementResult,
  TrialBalanceResult,
} from "@/domain/accounting/financial-statements";
import { formatLempiras, lempirasToCents } from "@/domain/sar/money";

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

interface FinancialStatementsData {
  company: {
    legalName: string;
    tradeName: string;
    rtn: string;
    socialCapitalCents: number;
    priorLegalReserveCents: number;
    openingCashCents: number;
    applySolidarityContribution: boolean;
  };
  period: {
    year: number;
    month: number;
    scope: "MONTH" | "YEAR";
    periodStartIso: string;
    asOfDateIso: string;
    asOfDateFormatted: string;
    periodLabel: string;
  };
  incomeStatement: IncomeStatementResult;
  balanceSheet: BalanceSheetResult;
  trialBalance: TrialBalanceResult;
}

function StatementLine({
  label,
  amountCents,
  bold,
  indent,
  highlight,
}: {
  label: string;
  amountCents: number;
  bold?: boolean;
  indent?: boolean;
  highlight?: "primary" | "muted" | "negative";
}) {
  return (
    <div
      className={`flex items-center justify-between py-1.5 text-sm tabular-nums ${
        indent ? "pl-4 text-xs" : ""
      } ${bold ? "font-bold" : ""} ${
        highlight === "primary"
          ? "rounded-md bg-primary/10 px-2.5 text-primary"
          : highlight === "muted"
            ? "rounded-md bg-muted/60 px-2.5"
            : ""
      }`}
    >
      <span className={indent ? "text-muted-foreground" : undefined}>{label}</span>
      <span
        className={
          highlight === "negative" && amountCents < 0 ? "text-red-700" : undefined
        }
      >
        {formatLempiras(amountCents)}
      </span>
    </div>
  );
}

export function FinancialStatementsView({ data }: { data: FinancialStatementsData }) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const { company, period, incomeStatement: is, balanceSheet: bs, trialBalance: tb } = data;
  const years = [period.year - 1, period.year, period.year + 1];

  // Modal de parámetros patrimoniales
  const [configOpen, setConfigOpen] = useState(false);
  const [capitalStr, setCapitalStr] = useState((company.socialCapitalCents / 100).toFixed(2));
  const [reserveStr, setReserveStr] = useState((company.priorLegalReserveCents / 100).toFixed(2));
  const [openingCashStr, setOpeningCashStr] = useState((company.openingCashCents / 100).toFixed(2));
  const [applySolidarity, setApplySolidarity] = useState(company.applySolidarityContribution);
  const [saving, setSaving] = useState(false);

  const navigatePeriod = (nextYear: number, nextMonth: number, nextScope: "MONTH" | "YEAR") => {
    router.push(`/estados-financieros?year=${nextYear}&month=${nextMonth}&scope=${nextScope}`);
  };

  const handleSaveConfig = async () => {
    let socialCapitalCents = 0;
    let priorLegalReserveCents = 0;
    let openingCashCents = 0;
    try {
      socialCapitalCents = lempirasToCents(capitalStr);
      priorLegalReserveCents = lempirasToCents(reserveStr);
      openingCashCents = lempirasToCents(openingCashStr);
    } catch {
      toast.error("Revise los montos ingresados.");
      return;
    }

    setSaving(true);
    const res = await updateAccountingConfigAction({
      userId: activeUser.id,
      socialCapitalCents,
      priorLegalReserveCents,
      openingCashCents,
      applySolidarityContribution: applySolidarity,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Parámetros contables actualizados.");
    setConfigOpen(false);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Encabezado y controles */}
      <div className="no-print flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Estados Financieros y Balances</h1>
          <p className="text-xs text-muted-foreground">
            {company.legalName} · NIIF para las PYMES (JUNTEC Honduras) · {period.periodLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-tour="ef-controls">
          <Select
            value={period.scope}
            onValueChange={(v) => navigatePeriod(period.year, period.month, v as "MONTH" | "YEAR")}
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
              navigatePeriod(period.year, Number.parseInt(v, 10), period.scope)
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
              navigatePeriod(Number.parseInt(v, 10), period.month, period.scope)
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

          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setConfigOpen(true)}
          >
            <Settings2 className="h-3.5 w-3.5" />
            Patrimonio
          </Button>

          <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
            <a
              href={`/api/exports/financial-statements?year=${period.year}&month=${period.month}&scope=${period.scope}`}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </a>
          </Button>

          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Imprimir / PDF
          </Button>
        </div>
      </div>

      {/* KPIs ejecutivos */}
      <div className="no-print grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="ef-kpis">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Total Activos
            </CardTitle>
            {bs.isBalanced && (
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
            <div className="text-2xl font-bold tabular-nums">
              {formatLempiras(bs.totalAssetsCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              PPE neto: {formatLempiras(bs.fixedAssetsNetCents)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Resultado neto ({period.scope === "YEAR" ? "Anual" : "Mes"})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold tabular-nums ${
                is.netIncomeCents >= 0 ? "text-emerald-700" : "text-red-700"
              }`}
            >
              {formatLempiras(is.netIncomeCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Margen bruto: {is.grossMarginPercent}% · Neto: {is.netMarginPercent}%
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Patrimonio neto
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-primary">
              {formatLempiras(bs.totalEquityCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Pasivo total: {formatLempiras(bs.totalLiabilitiesCents)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Razones financieras
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {bs.currentRatio !== null ? `${bs.currentRatio.toFixed(2)}x` : "N/A"}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Liquidez corriente · Endeudamiento: {bs.debtToAssetsPercent}%
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Encabezado formal para impresión */}
      <div className="hidden border-b pb-3 text-center print:block">
        <h2 className="text-lg font-bold uppercase">{company.legalName}</h2>
        <p className="font-mono text-xs">RTN: {company.rtn}</p>
        <p className="text-xs">
          Estados Financieros conforme a NIIF para las PYMES (JUNTEC Honduras) · Expresados en
          Lempiras (L)
        </p>
        <p className="text-xs font-semibold">
          {period.periodLabel} · Corte al {period.asOfDateFormatted}
        </p>
      </div>

      {/* Estados Financieros en pestañas */}
      <Tabs defaultValue="balance" className="space-y-4" data-tour="ef-tabs">
        <TabsList className="no-print">
          <TabsTrigger value="balance" className="gap-1.5">
            <Scale className="h-4 w-4" />
            Balance General (Sec. 4)
          </TabsTrigger>
          <TabsTrigger value="resultados">Estado de Resultados (Sec. 5)</TabsTrigger>
          <TabsTrigger value="balanza">Balanza de Comprobación</TabsTrigger>
        </TabsList>

        {/* TAB 1: BALANCE GENERAL */}
        <TabsContent value="balance" className="print-letter">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* ACTIVOS */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  ACTIVOS (al {period.asOfDateFormatted})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Activo Corriente
                </p>
                {bs.bankBalancesCents !== 0 ? (
                  <>
                    <StatementLine
                      indent
                      label="Efectivo en caja (1101)"
                      amountCents={bs.cashOnHandCents}
                    />
                    <StatementLine
                      indent
                      label="Bancos — cuentas bancarias (1102)"
                      amountCents={bs.bankBalancesCents}
                    />
                  </>
                ) : (
                  <StatementLine
                    indent
                    label="Efectivo y equivalentes de efectivo"
                    amountCents={bs.cashAndBanksCents}
                  />
                )}
                <StatementLine
                  indent
                  label="Cuentas por cobrar comerciales"
                  amountCents={bs.accountsReceivableCents}
                />
                <StatementLine
                  indent
                  label="Inventarios (al costo histórico)"
                  amountCents={bs.inventoryValueCents}
                />
                {bs.prepaidAndOtherCurrentAssetsCents !== 0 && (
                  <StatementLine
                    indent
                    label="Gastos pagados por anticipado y otros (1106)"
                    amountCents={bs.prepaidAndOtherCurrentAssetsCents}
                  />
                )}
                {bs.isvTaxCreditAssetCents > 0 && (
                  <StatementLine
                    indent
                    label="Crédito fiscal ISV a favor"
                    amountCents={bs.isvTaxCreditAssetCents}
                  />
                )}
                <StatementLine
                  bold
                  highlight="muted"
                  label="Total Activo Corriente"
                  amountCents={bs.totalCurrentAssetsCents}
                />

                <Separator className="my-2" />
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Activo No Corriente
                </p>
                <StatementLine
                  indent
                  label="Propiedad, planta y equipo (costo histórico)"
                  amountCents={bs.fixedAssetsGrossCents}
                />
                <StatementLine
                  indent
                  label="(-) Depreciación acumulada"
                  amountCents={-bs.accumulatedDepreciationCents}
                />
                <StatementLine
                  bold
                  highlight="muted"
                  label="Total Activo No Corriente (PPE neto)"
                  amountCents={bs.totalNonCurrentAssetsCents}
                />

                <Separator className="my-2" />
                <StatementLine
                  bold
                  highlight="primary"
                  label="TOTAL ACTIVOS"
                  amountCents={bs.totalAssetsCents}
                />
              </CardContent>
            </Card>

            {/* PASIVOS + PATRIMONIO */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  PASIVOS Y PATRIMONIO (al {period.asOfDateFormatted})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Pasivo Corriente
                </p>
                <StatementLine
                  indent
                  label="Cuentas por pagar a proveedores (corrientes)"
                  amountCents={bs.currentPayablesCents}
                />
                <StatementLine
                  indent
                  label="Porción corriente cuentas por pagar al crédito (≤ 12 m)"
                  amountCents={bs.shortTermCreditPayablesCents}
                />
                {bs.laborAndOtherCurrentLiabilitiesCents !== 0 && (
                  <StatementLine
                    indent
                    label="Obligaciones laborales y provisiones por pagar (2105)"
                    amountCents={bs.laborAndOtherCurrentLiabilitiesCents}
                  />
                )}
                <StatementLine
                  indent
                  label="ISV por pagar al SAR"
                  amountCents={bs.isvPayableLiabilityCents}
                />
                <StatementLine
                  indent
                  label="ISR por pagar estimado"
                  amountCents={bs.incomeTaxPayableCents}
                />
                <StatementLine
                  bold
                  highlight="muted"
                  label="Total Pasivo Corriente"
                  amountCents={bs.totalCurrentLiabilitiesCents}
                />

                {bs.totalNonCurrentLiabilitiesCents > 0 && (
                  <>
                    <p className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Pasivo No Corriente
                    </p>
                    <StatementLine
                      indent
                      label="Obligaciones al crédito a largo plazo (> 12 m)"
                      amountCents={bs.longTermCreditPayablesCents}
                    />
                  </>
                )}

                <StatementLine
                  bold
                  label="TOTAL PASIVOS"
                  amountCents={bs.totalLiabilitiesCents}
                />

                <Separator className="my-2" />
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Patrimonio
                </p>
                <StatementLine
                  indent
                  label="Capital social suscrito y pagado"
                  amountCents={bs.socialCapitalCents}
                />
                <StatementLine
                  indent
                  label="Reserva legal (Art. 32 Código de Comercio)"
                  amountCents={bs.legalReserveCents}
                />
                <StatementLine
                  indent
                  label="Resultados acumulados de ejercicios anteriores"
                  amountCents={bs.retainedEarningsCents}
                />
                <StatementLine
                  indent
                  label="Resultado disponible del período actual"
                  amountCents={bs.currentPeriodDistributableIncomeCents}
                />
                <StatementLine
                  bold
                  highlight="muted"
                  label="TOTAL PATRIMONIO"
                  amountCents={bs.totalEquityCents}
                />

                <Separator className="my-2" />
                <StatementLine
                  bold
                  highlight="primary"
                  label="TOTAL PASIVO Y PATRIMONIO"
                  amountCents={bs.totalLiabilitiesAndEquityCents}
                />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: ESTADO DE RESULTADOS */}
        <TabsContent value="resultados" className="print-letter">
          <Card className="mx-auto max-w-3xl">
            <CardHeader>
              <CardTitle className="text-base">
                Estado de Resultados — {period.periodLabel}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <StatementLine
                label="Ingresos por ventas brutas (base neta sin ISV)"
                amountCents={is.grossSalesCents}
              />
              <StatementLine
                indent
                label="(-) Devoluciones y rebajas (Notas de Crédito 07)"
                amountCents={-is.salesReturnsCents}
              />
              <StatementLine
                indent
                label="(+) Ajustes y cargos facturados (Notas de Débito 08)"
                amountCents={is.salesDebitAdjustmentsCents}
              />
              <StatementLine
                bold
                highlight="muted"
                label="Ingresos netos de actividades ordinarias"
                amountCents={is.netRevenueCents}
              />

              <StatementLine
                label="(-) Costo de ventas"
                amountCents={-is.costOfSalesCents}
              />
              <StatementLine
                bold
                highlight="muted"
                label={`Utilidad bruta (${is.grossMarginPercent} %)`}
                amountCents={is.grossProfitCents}
              />

              <Separator className="my-2" />
              <StatementLine
                indent
                label="(-) Gastos generales y de administración"
                amountCents={-is.operatingExpensesCents}
              />
              <StatementLine
                indent
                label="(-) Gasto por depreciación de propiedad, planta y equipo"
                amountCents={-is.depreciationExpenseCents}
              />
              <StatementLine
                bold
                highlight="muted"
                label={`Utilidad operativa (${is.operatingMarginPercent} %)`}
                amountCents={is.operatingIncomeCents}
              />

              {(is.financialIncomeCents > 0 || is.financialExpensesCents > 0) && (
                <>
                  <Separator className="my-2" />
                  {is.financialIncomeCents > 0 && (
                    <StatementLine
                      indent
                      label="(+) Ingresos financieros (intereses bancarios)"
                      amountCents={is.financialIncomeCents}
                    />
                  )}
                  {is.financialExpensesCents > 0 && (
                    <StatementLine
                      indent
                      label="(-) Gastos financieros y comisiones bancarias"
                      amountCents={-is.financialExpensesCents}
                    />
                  )}
                  <StatementLine
                    bold
                    highlight="muted"
                    label="Utilidad antes de Impuesto Sobre la Renta"
                    amountCents={is.incomeBeforeTaxCents}
                  />
                </>
              )}

              <Separator className="my-2" />
              <StatementLine
                indent
                label="(-) Impuesto Sobre la Renta — ISR 25 % (Ley del ISR)"
                amountCents={-is.isr25Cents}
              />
              {is.solidarityContributionCents > 0 && (
                <StatementLine
                  indent
                  label="(-) Aportación Solidaria Temporal 5 % (excedente > L 1,000,000)"
                  amountCents={-is.solidarityContributionCents}
                />
              )}
              <StatementLine
                bold
                highlight="primary"
                label={`Utilidad (Pérdida) Neta del Período (${is.netMarginPercent} %)`}
                amountCents={is.netIncomeCents}
              />

              <Separator className="my-2" />
              <StatementLine
                indent
                label="(-) Reserva Legal 5 % (Art. 32 Código de Comercio, tope 20 % capital)"
                amountCents={-is.legalReserveAdditionCents}
              />
              <StatementLine
                bold
                label="Utilidad disponible después de reserva legal"
                amountCents={is.distributableIncomeCents}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: BALANZA DE COMPROBACIÓN */}
        <TabsContent value="balanza" className="print-letter">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">
                Balanza de Comprobación ({period.periodLabel})
              </CardTitle>
              <Badge
                variant="outline"
                className={
                  tb.isBalanced
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-red-300 bg-red-50 text-red-800"
                }
              >
                {tb.isBalanced ? "Sumas iguales (Cuadrada)" : "Descuadrada"}
              </Badge>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Código</TableHead>
                      <TableHead>Cuenta contable</TableHead>
                      <TableHead>Grupo</TableHead>
                      <TableHead className="text-right">Debe (L)</TableHead>
                      <TableHead className="text-right">Haber (L)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tb.lines.map((line) => (
                      <TableRow key={line.code}>
                        <TableCell className="font-mono text-xs font-semibold">
                          {line.code}
                        </TableCell>
                        <TableCell className="text-sm">{line.accountName}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-[10px]">
                            {line.group}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {line.debitCents > 0 ? formatLempiras(line.debitCents) : "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {line.creditCents > 0 ? formatLempiras(line.creditCents) : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/60 font-bold">
                      <TableCell colSpan={3} className="text-right">
                        SUMAS IGUALES
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLempiras(tb.totalDebitCents)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLempiras(tb.totalCreditCents)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Firmas formales visibles al imprimir */}
      <div className="hidden pt-12 print:grid print:grid-cols-2 print:gap-12">
        <div className="border-t border-slate-900 pt-2 text-center text-xs">
          <p className="font-semibold">Representante Legal</p>
          <p className="text-slate-600">{company.legalName}</p>
        </div>
        <div className="border-t border-slate-900 pt-2 text-center text-xs">
          <p className="font-semibold">Contador Público Colegiado</p>
          <p className="text-slate-600">Colegio de Peritos Mercantiles / Contadores de Honduras</p>
        </div>
      </div>

      {/* Dialog Parámetros Patrimoniales */}
      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Parámetros contables y patrimoniales</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Capital social suscrito y pagado (L)</Label>
              <Input value={capitalStr} onChange={(e) => setCapitalStr(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Reserva legal acumulada previa (L)</Label>
              <Input value={reserveStr} onChange={(e) => setReserveStr(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Saldo inicial de efectivo en caja (L)</Label>
              <Input value={openingCashStr} onChange={(e) => setOpeningCashStr(e.target.value)} />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="apply-solidarity"
                checked={applySolidarity}
                onCheckedChange={(v) => setApplySolidarity(v === true)}
              />
              <Label htmlFor="apply-solidarity" className="text-xs font-normal">
                Aplicar Aportación Solidaria 5 % sobre excedente de L 1,000,000.00
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfigOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleSaveConfig}>
              {saving ? "Guardando..." : "Guardar parámetros"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
