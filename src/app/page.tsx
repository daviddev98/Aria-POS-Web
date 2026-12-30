import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  FileText,
  Landmark,
  Package,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CaiTrafficBadge } from "@/components/cai/cai-traffic-badge";
import { getPeriodReportsUseCase } from "@/application/use-cases/reports";
import { formatMilliUnits, isLowStock } from "@/domain/inventory/stock";
import { evaluatePayable } from "@/domain/sales/payables";
import { evaluateReceivable } from "@/domain/sales/receivables";
import {
  evaluateCaiAuthorization,
  getUnusedRangeNotice,
} from "@/domain/sar/cai-authorization";
import {
  formatHondurasDate,
  formatIsoCalendarDate,
  getDmcDueDate,
  getIsvDueDate,
  toHondurasCalendarDate,
} from "@/domain/sar/dates";
import { getDocumentTypeDefinition } from "@/domain/sar/document-types";
import { formatLempiras, sumMoney } from "@/domain/sar/money";
import {
  isModuleVisible,
  isSectionVisible,
  parseModuleVisibilityConfig,
} from "@/domain/settings/module-visibility";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const now = new Date();
  const todayCal = toHondurasCalendarDate(now);
  const todayIso = formatIsoCalendarDate(todayCal);

  const [
    company,
    todayInvoices,
    periodReport,
    caiAuthorizations,
    openCashSession,
    receivables,
    payables,
    products,
    recentInvoices,
  ] = await Promise.all([
    prisma.company.findFirst(),
    prisma.invoice.findMany({
      where: { issueDateHonduras: todayIso, status: "EMITIDA" },
    }),
    getPeriodReportsUseCase(todayCal.year, todayCal.month),
    prisma.caiAuthorization.findMany({
      include: { emissionPoint: { include: { establishment: true } } },
      orderBy: [{ documentTypeCode: "asc" }, { isActive: "desc" }, { createdAt: "desc" }],
    }),
    prisma.cashSession.findFirst({
      where: { status: "ABIERTA" },
      include: { user: true },
    }),
    prisma.receivable.findMany({
      include: { customer: true, invoice: true },
    }),
    prisma.payable.findMany({
      include: {
        supplier: true,
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    }),
    prisma.product.findMany({ where: { isActive: true } }),
    prisma.invoice.findMany({
      orderBy: [{ issuedAt: "desc" }],
      take: 8,
    }),
  ]);

  const thresholds = {
    warningRemainingPercent: company?.caiWarnPercent ?? 20,
    criticalRemainingPercent: company?.caiCritPercent ?? 5,
    warningDaysRemaining: company?.caiWarnDays ?? 30,
    criticalDaysRemaining: company?.caiCritDays ?? 7,
  };

  const salesTodayCents = sumMoney(todayInvoices.map((i) => i.totalCents));
  const netMonthSalesCents = periodReport.isvReport.summary.netSalesCents;
  const monthIsvDebitCents = periodReport.isvReport.summary.totalIsvDebitCents;

  // Evaluar CAI activos por tipo (01, 07, 08) y avisos art. 42 en vencidos
  const activeCais = caiAuthorizations
    .filter((c) => c.isActive)
    .map((c) => {
      const state = {
        id: c.id,
        cai: c.cai,
        establishment: c.emissionPoint.establishment.code,
        emissionPoint: c.emissionPoint.code,
        documentTypeCode: c.documentTypeCode,
        rangeStart: c.rangeStart,
        rangeEnd: c.rangeEnd,
        nextCorrelative: c.nextCorrelative,
        expirationDate: c.expirationDate,
        isActive: c.isActive,
      };
      return {
        raw: c,
        docName: getDocumentTypeDefinition(c.documentTypeCode)?.name ?? c.documentTypeCode,
        evaluation: evaluateCaiAuthorization(state, now, thresholds),
      };
    });

  const unusedExpiredNotices = caiAuthorizations
    .map((c) => ({
      cai: c.cai,
      docName: getDocumentTypeDefinition(c.documentTypeCode)?.name ?? c.documentTypeCode,
      notice: getUnusedRangeNotice(
        {
          id: c.id,
          cai: c.cai,
          establishment: c.emissionPoint.establishment.code,
          emissionPoint: c.emissionPoint.code,
          documentTypeCode: c.documentTypeCode,
          rangeStart: c.rangeStart,
          rangeEnd: c.rangeEnd,
          nextCorrelative: c.nextCorrelative,
          expirationDate: c.expirationDate,
          isActive: c.isActive,
        },
        now,
      ),
    }))
    .filter((item) => item.notice.hasUnusedDocuments);

  const overdueReceivables = receivables
    .map((r) => ({
      rec: r,
      eval: evaluateReceivable({
        originalAmountCents: r.originalAmountCents,
        paidAmountCents: r.paidAmountCents,
        dueDate: r.dueDate,
        currentDate: todayIso,
      }),
    }))
    .filter((item) => item.eval.status === "VENCIDA");

  const overduePayables = payables
    .map((p) => ({
      pay: p,
      eval: evaluatePayable({
        originalAmountCents: p.originalAmountCents,
        paidAmountCents: p.paidAmountCents,
        dueDate: p.dueDate,
        currentDate: todayIso,
        payableType: p.payableType === "CREDITO" ? "CREDITO" : "CORRIENTE",
        installments: p.installments.map((inst) => ({
          installmentNumber: inst.installmentNumber,
          dueDate: inst.dueDate,
          amountCents: inst.amountCents,
          paidAmountCents: inst.paidAmountCents,
        })),
      }),
    }))
    .filter((item) => item.eval.status === "VENCIDA");

  const lowStockProducts = products.filter((p) =>
    isLowStock(p.stockMilliUnits, p.minStockMilliUnits),
  );

  const isvDueFormatted = formatHondurasDate(getIsvDueDate(todayCal.year, todayCal.month));
  const dmcDueFormatted = formatHondurasDate(getDmcDueDate(todayCal.year, todayCal.month));

  const moduleVisibility = parseModuleVisibilityConfig(company?.moduleConfigJson);
  const showKpis = isSectionVisible(moduleVisibility, "dashboard.kpis");
  const showCai = isSectionVisible(moduleVisibility, "dashboard.cai");
  const showAlerts = isSectionVisible(moduleVisibility, "dashboard.alerts");
  const showRecent = isSectionVisible(moduleVisibility, "dashboard.recent");
  const anyDashboardPanelVisible = showKpis || showCai || showAlerts || showRecent;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Panel principal</h1>
          <p className="text-sm text-muted-foreground">
            {company?.legalName ?? "Aria"} · {formatHondurasDate(todayCal)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isModuleVisible(moduleVisibility, "reportes") && (
            <Button asChild variant="outline" size="sm">
              <Link href="/reportes">Reportes e ISV</Link>
            </Button>
          )}
          {isModuleVisible(moduleVisibility, "pos") && (
            <Button asChild size="sm" className="gap-1.5">
              <Link href="/pos">
                <ShoppingCart className="h-4 w-4" />
                Nueva venta POS
              </Link>
            </Button>
          )}
        </div>
      </div>

      {!anyDashboardPanelVisible && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="text-sm font-medium">
              Todos los paneles parciales del Panel principal están ocultos.
            </p>
            <Button asChild size="sm" variant="outline">
              <Link href="/configuracion?tab=modulos">Personalizar mapa de módulos</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* KPIs principales */}
      {showKpis && (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="dashboard-kpis">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Ventas de hoy
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{formatLempiras(salesTodayCents)}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {todayInvoices.length} factura(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Ventas netas del mes
            </CardTitle>
            <FileText className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {formatLempiras(netMonthSalesCents)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              ISV débito del mes
            </CardTitle>
            <CalendarClock className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {formatLempiras(monthIsvDebitCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Declaración ISV vence: <span className="font-medium text-foreground">{isvDueFormatted}</span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Estado de caja
            </CardTitle>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={
                  openCashSession
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-100 text-slate-700"
                }
              >
                {openCashSession ? "Turno abierto" : "Caja cerrada"}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {openCashSession
                ? `Cajero: ${openCashSession.user.name} · Fondo ${formatLempiras(openCashSession.openingFundCents)}`
                : "Abra un turno en Caja antes de cobrar en efectivo"}
            </p>
          </CardContent>
        </Card>
      </div>
      )}

      {/* Semáforo de CAI */}
      {showCai && (
      <Card data-tour="dashboard-cai">
        <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Semáforo CAI (000-001)
            </CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link href="/cai">Administrar CAI</Link>
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            {activeCais.map((item) => (
              <div
                key={item.raw.id}
                className="flex flex-col justify-between rounded-lg border bg-card p-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      {item.raw.documentTypeCode} · {item.docName}
                    </span>
                    <CaiTrafficBadge status={item.evaluation.trafficLight} />
                  </div>
                  <p className="break-all font-mono text-xs text-muted-foreground">
                    {item.raw.cai}
                  </p>
                </div>

                <div className="mt-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Disponibles:</span>
                    <span className="font-semibold tabular-nums">
                      {item.evaluation.remainingCount} / {item.evaluation.totalRange} (
                      {item.evaluation.remainingPercentInteger}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={
                        item.evaluation.trafficLight === "VERDE"
                          ? "h-full bg-emerald-500"
                          : item.evaluation.trafficLight === "AMARILLO"
                            ? "h-full bg-amber-500"
                            : "h-full bg-red-600"
                      }
                      style={{ width: `${Math.min(100, item.evaluation.remainingPercentInteger)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Vence: {item.evaluation.expirationDateFormatted}</span>
                    <span className="font-medium text-foreground">
                      {item.evaluation.daysRemaining >= 0
                        ? `${item.evaluation.daysRemaining} día(s)`
                        : `Vencido hace ${Math.abs(item.evaluation.daysRemaining)} d`}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      )}

      {/* Alertas fiscales y operativas */}
      {showAlerts && (
      <div className="grid gap-4 lg:grid-cols-2" data-tour="dashboard-alerts">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Alertas fiscales y vencimientos SAR
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Alert>
              <CalendarClock className="h-4 w-4" />
              <AlertTitle>Próximos vencimientos del período actual</AlertTitle>
              <AlertDescription className="text-xs">
                <strong>Declaración ISV (10 días calendario):</strong> {isvDueFormatted} ·{" "}
                <strong>DMC Formulario 527 (8 días calendario):</strong> {dmcDueFormatted}
              </AlertDescription>
            </Alert>

            {activeCais
              .filter((c) => c.evaluation.trafficLight !== "VERDE")
              .map((c) => (
                <Alert
                  key={c.raw.id}
                  variant={c.evaluation.trafficLight === "BLOQUEADO" ? "destructive" : "default"}
                  className={
                    c.evaluation.trafficLight !== "BLOQUEADO"
                      ? "border-amber-300 bg-amber-50/70 text-amber-950"
                      : undefined
                  }
                >
                  <ShieldAlert className="h-4 w-4" />
                  <AlertTitle>
                    CAI {c.docName} en estado {c.evaluation.trafficLight}
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    Restan {c.evaluation.remainingCount} documentos ({c.evaluation.remainingPercentInteger}
                    %) y {c.evaluation.daysRemaining} días para su vencimiento (
                    {c.evaluation.expirationDateFormatted}).
                  </AlertDescription>
                </Alert>
              ))}

            {unusedExpiredNotices.map((u) => (
              <Alert key={u.cai} className="border-slate-300 bg-slate-50">
                <ShieldAlert className="h-4 w-4 text-slate-700" />
                <AlertTitle>Aviso art. 42 — Documentos no utilizados ({u.docName})</AlertTitle>
                <AlertDescription className="text-xs">{u.notice.message}</AlertDescription>
              </Alert>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Landmark className="h-5 w-5 text-primary" />
              Cobros, pagos vencidos e inventario
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm font-medium">
                <span>Cuentas por cobrar vencidas ({overdueReceivables.length})</span>
                <Link
                  href="/cuentas-por-cobrar"
                  className="text-xs text-primary hover:underline"
                >
                  Ver todas
                </Link>
              </div>
              {overdueReceivables.length === 0 ? (
                <p className="text-xs text-muted-foreground">No hay cuentas vencidas.</p>
              ) : (
                <div className="space-y-2">
                  {overdueReceivables.map((item) => (
                    <div
                      key={item.rec.id}
                      className="flex items-center justify-between rounded-md border border-red-200 bg-red-50/60 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-red-950">{item.rec.customer.name}</p>
                        <p className="text-red-800">
                          {item.rec.invoice.documentNumber} · Vencida hace {item.eval.daysOverdue}{" "}
                          día(s)
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-red-900">
                        {formatLempiras(item.eval.balanceCents)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm font-medium">
                <span>Cuentas por pagar vencidas ({overduePayables.length})</span>
                <Link
                  href="/cuentas-por-pagar"
                  className="text-xs text-primary hover:underline"
                >
                  Ver todas
                </Link>
              </div>
              {overduePayables.length === 0 ? (
                <p className="text-xs text-muted-foreground">No hay pagos a proveedores vencidos.</p>
              ) : (
                <div className="space-y-2">
                  {overduePayables.map((item) => (
                    <div
                      key={item.pay.id}
                      className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-amber-950">{item.pay.supplier.name}</p>
                        <p className="text-amber-800">
                          {item.pay.documentReference} · Vencida hace {item.eval.daysOverdue} día(s)
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-amber-950">
                        {formatLempiras(item.eval.balanceCents)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm font-medium">
                <span className="flex items-center gap-1.5">
                  <Package className="h-4 w-4 text-amber-600" />
                  Stock bajo ({lowStockProducts.length})
                </span>
                <Link href="/inventario" className="text-xs text-primary hover:underline">
                  Ir a inventario
                </Link>
              </div>
              {lowStockProducts.length === 0 ? (
                <p className="text-xs text-muted-foreground">Todo el catálogo sobre stock mínimo.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {lowStockProducts.slice(0, 6).map((p) => (
                    <Badge
                      key={p.id}
                      variant="outline"
                      className="border-amber-300 bg-amber-50 text-amber-900 text-xs"
                    >
                      {p.sku}: {p.name.slice(0, 26)} ({formatMilliUnits(p.stockMilliUnits)} {p.unit})
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      )}

      {/* Últimas facturas */}
      {showRecent && (
      <Card data-tour="dashboard-recent">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Últimas facturas</CardTitle>
          <Button asChild variant="ghost" size="sm" className="gap-1">
            <Link href="/facturas">
              Ver historial completo
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Correlativo</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentInvoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-mono text-xs font-medium">
                      {inv.documentNumber}
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatHondurasDate(inv.issueDateHonduras)}
                    </TableCell>
                    <TableCell className="text-sm">{inv.customerNameSnapshot}</TableCell>
                    <TableCell>
                      <Badge
                        variant={inv.status === "ANULADA" ? "destructive" : "secondary"}
                        className={
                          inv.status === "EMITIDA"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : undefined
                        }
                      >
                        {inv.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatLempiras(inv.totalCents)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/facturas/${inv.id}`}>Ver / Imprimir</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      )}
    </div>
  );
}
