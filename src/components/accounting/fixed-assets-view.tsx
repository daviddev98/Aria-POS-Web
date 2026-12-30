"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArchiveX, Building2, Download, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import {
  createFixedAssetAction,
  disposeFixedAssetAction,
} from "@/app/actions/fiscal-actions";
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
import { Textarea } from "@/components/ui/textarea";
import {
  calculateDefaultResidualCents,
  FIXED_ASSET_CATEGORIES,
  FIXED_ASSET_CATEGORY_LIST,
  FixedAssetCategoryCode,
  FixedAssetEvaluation,
  FixedAssetInput,
  FixedAssetsSummary,
  FixedAssetStatus,
} from "@/domain/accounting/fixed-assets";
import { formatHondurasDate } from "@/domain/sar/dates";
import { formatLempiras, lempirasToCents } from "@/domain/sar/money";

interface AssetRow {
  asset: FixedAssetInput;
  evaluation: FixedAssetEvaluation;
  location: string | null;
  serialNumber: string | null;
  supplierName: string | null;
  invoiceReference: string | null;
  disposalReason: string | null;
}

export function FixedAssetsView({
  defaultDateIso,
  summary,
  items,
}: {
  defaultDateIso: string;
  summary: FixedAssetsSummary;
  items: AssetRow[];
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"TODAS" | FixedAssetCategoryCode>("TODAS");
  const [statusFilter, setStatusFilter] = useState<"TODOS" | FixedAssetStatus>("TODOS");

  // Modal crear activo fijo
  const [createOpen, setCreateOpen] = useState(false);
  const [assetCode, setAssetCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<FixedAssetCategoryCode>("COMPUTO");
  const [location, setLocation] = useState("Casa Matriz Tegucigalpa");
  const [serialNumber, setSerialNumber] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [invoiceReference, setInvoiceReference] = useState("");
  const [acquisitionDate, setAcquisitionDate] = useState(defaultDateIso);
  const [costStr, setCostStr] = useState("");
  const [usefulLifeStr, setUsefulLifeStr] = useState(
    String(FIXED_ASSET_CATEGORIES.COMPUTO.defaultUsefulLifeYears),
  );
  const [residualStr, setResidualStr] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Modal baja de activo
  const [disposeTarget, setDisposeTarget] = useState<AssetRow | null>(null);
  const [disposalDate, setDisposalDate] = useState(defaultDateIso);
  const [disposalReason, setDisposalReason] = useState("");
  const [disposalAmountStr, setDisposalAmountStr] = useState("0.00");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((row) => {
      if (categoryFilter !== "TODAS" && row.asset.category !== categoryFilter) return false;
      if (statusFilter !== "TODOS" && row.evaluation.effectiveStatus !== statusFilter) return false;
      if (q.length > 0) {
        const hay =
          `${row.asset.assetCode} ${row.asset.name} ${row.serialNumber ?? ""} ${row.location ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, categoryFilter, statusFilter]);

  const defaultResidualPreviewCents = useMemo(() => {
    try {
      const cost = lempirasToCents(costStr);
      if (cost <= 0) return null;
      return calculateDefaultResidualCents(cost, category);
    } catch {
      return null;
    }
  }, [costStr, category]);

  const handleCategoryChange = (next: FixedAssetCategoryCode) => {
    setCategory(next);
    setUsefulLifeStr(String(FIXED_ASSET_CATEGORIES[next].defaultUsefulLifeYears));
    setResidualStr("");
  };

  const handleCreate = async () => {
    let costCents = 0;
    try {
      costCents = lempirasToCents(costStr);
    } catch {
      toast.error("Costo de adquisición inválido.");
      return;
    }

    let customResidual: number | undefined;
    if (residualStr.trim().length > 0) {
      try {
        customResidual = lempirasToCents(residualStr);
      } catch {
        toast.error("Valor residual inválido.");
        return;
      }
    }

    const lifeYears = Number.parseInt(usefulLifeStr || "0", 10);

    setSaving(true);
    const res = await createFixedAssetAction({
      userId: activeUser.id,
      assetCode,
      name,
      category,
      location: location.trim() || null,
      serialNumber: serialNumber.trim() || null,
      supplierName: supplierName.trim() || null,
      invoiceReference: invoiceReference.trim() || null,
      acquisitionDate,
      acquisitionCostCents: costCents,
      residualValueCents: customResidual,
      usefulLifeYears: Number.isNaN(lifeYears) ? undefined : lifeYears,
      notes: notes.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Activo fijo ${res.data.assetCode} registrado.`);
    setCreateOpen(false);
    setAssetCode("");
    setName("");
    setSerialNumber("");
    setSupplierName("");
    setInvoiceReference("");
    setCostStr("");
    setResidualStr("");
    setNotes("");
    router.refresh();
  };

  const handleDispose = async () => {
    if (!disposeTarget) return;
    let amountCents = 0;
    try {
      amountCents = disposalAmountStr.trim() ? lempirasToCents(disposalAmountStr) : 0;
    } catch {
      toast.error("Valor de venta/rescate inválido.");
      return;
    }

    setSaving(true);
    const res = await disposeFixedAssetAction({
      assetId: disposeTarget.asset.id,
      userId: activeUser.id,
      disposalDate,
      disposalReason,
      disposalAmountCents: amountCents,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Activo ${disposeTarget.asset.assetCode} dado de baja.`);
    setDisposeTarget(null);
    setDisposalReason("");
    setDisposalAmountStr("0.00");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Activo Fijo</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <a href="/api/exports/fixed-assets">
              <Download className="h-4 w-4" />
              Exportar registro SAR (CSV)
            </a>
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Registrar activo fijo
          </Button>
        </div>
      </div>

      {/* KPIs de Propiedad, Planta y Equipo */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="af-kpis">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Costo histórico (activos vigentes)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {formatLempiras(summary.activeGrossCostCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {summary.activeCount} en uso · {summary.fullyDepreciatedCount} depreciado(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Depreciación acumulada
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-amber-700">
              {formatLempiras(summary.activeAccumulatedDepreciationCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Método línea recta (SAR HN)</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Valor neto en libros (PPE)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-primary">
              {formatLempiras(summary.activeNetBookValueCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Reflejado en Balance General</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Depreciación mensual actual
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {formatLempiras(summary.currentMonthlyDepreciationCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {summary.disposedCount} dado(s) de baja
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Registro auxiliar de activos fijos */}
      <Card data-tour="af-table">
        <CardHeader className="pb-3" data-tour="af-filters">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-5 w-5 text-primary" />
              Registro auxiliar de activos fijos ({filtered.length})
            </CardTitle>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative w-full sm:w-60">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar código, nombre o serie..."
                  className="h-9 pl-9 text-xs"
                />
              </div>
              <Select
                value={categoryFilter}
                onValueChange={(v) => setCategoryFilter(v as "TODAS" | FixedAssetCategoryCode)}
              >
                <SelectTrigger className="h-9 w-full text-xs sm:w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODAS">Todas las categorías</SelectItem>
                  {FIXED_ASSET_CATEGORY_LIST.map((cat) => (
                    <SelectItem key={cat.code} value={cat.code}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as "TODOS" | FixedAssetStatus)}
              >
                <SelectTrigger className="h-9 w-full text-xs sm:w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos</SelectItem>
                  <SelectItem value="ACTIVO">Activos</SelectItem>
                  <SelectItem value="DEPRECIADO">Depreciados</SelectItem>
                  <SelectItem value="DADO_DE_BAJA">Dados de baja</SelectItem>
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
                  <TableHead>Activo</TableHead>
                  <TableHead>Categoría / Vida útil</TableHead>
                  <TableHead>Adquisición</TableHead>
                  <TableHead className="min-w-[140px]">Depreciación</TableHead>
                  <TableHead className="text-right">Costo / Residual</TableHead>
                  <TableHead className="text-right">Dep. Acumulada</TableHead>
                  <TableHead className="text-right">Valor en libros</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                      No hay activos fijos que coincidan con el filtro.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((row) => {
                    const cat = FIXED_ASSET_CATEGORIES[row.asset.category];
                    const st = row.evaluation.effectiveStatus;
                    return (
                      <TableRow key={row.asset.id}>
                        <TableCell>
                          <p className="font-mono text-xs font-semibold text-primary">
                            {row.asset.assetCode}
                          </p>
                          <p className="text-sm font-medium">{row.asset.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {row.location ?? "—"}
                            {row.serialNumber ? ` · Serie: ${row.serialNumber}` : ""}
                          </p>
                        </TableCell>

                        <TableCell className="text-xs">
                          <p className="font-medium">{cat.name}</p>
                          <p className="text-muted-foreground">
                            {cat.depreciable
                              ? `${(cat.annualRateBps / 100).toFixed(1).replace(/\.0$/, "")} % · ${row.asset.usefulLifeYears} años`
                              : "No depreciable"}
                          </p>
                        </TableCell>

                        <TableCell className="text-xs">
                          {formatHondurasDate(row.asset.acquisitionDate)}
                          {row.invoiceReference && (
                            <p className="font-mono text-[10px] text-muted-foreground">
                              {row.invoiceReference}
                            </p>
                          )}
                        </TableCell>

                        <TableCell>
                          {row.evaluation.depreciable ? (
                            <div className="space-y-1">
                              <div className="flex justify-between text-xs tabular-nums">
                                <span className="font-semibold">
                                  {row.evaluation.depreciationProgressPercent} %
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  {row.evaluation.elapsedMonths}/{row.evaluation.usefulLifeMonths} m
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                                <div
                                  className={
                                    st === "DADO_DE_BAJA"
                                      ? "h-full bg-slate-400"
                                      : st === "DEPRECIADO"
                                        ? "h-full bg-amber-500"
                                        : "h-full bg-primary"
                                  }
                                  style={{ width: `${row.evaluation.depreciationProgressPercent}%` }}
                                />
                              </div>
                              <p className="text-[10px] tabular-nums text-muted-foreground">
                                {formatLempiras(row.evaluation.monthlyDepreciationCents)}/mes
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">N/A</span>
                          )}
                        </TableCell>

                        <TableCell className="text-right text-xs tabular-nums">
                          <p className="font-medium">
                            {formatLempiras(row.asset.acquisitionCostCents)}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            Res: {formatLempiras(row.asset.residualValueCents)}
                          </p>
                        </TableCell>

                        <TableCell className="text-right text-xs tabular-nums text-amber-800">
                          {formatLempiras(row.evaluation.accumulatedDepreciationCents)}
                        </TableCell>

                        <TableCell className="text-right text-sm font-bold tabular-nums">
                          {formatLempiras(row.evaluation.netBookValueCents)}
                        </TableCell>

                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              st === "ACTIVO"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : st === "DEPRECIADO"
                                  ? "border-amber-200 bg-amber-50 text-amber-800"
                                  : "border-slate-300 bg-slate-100 text-slate-600"
                            }
                          >
                            {st === "DADO_DE_BAJA" ? "BAJA" : st}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-right">
                          {st !== "DADO_DE_BAJA" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="gap-1 text-xs text-destructive hover:text-destructive"
                              onClick={() => {
                                setDisposeTarget(row);
                                setDisposalDate(defaultDateIso);
                                setDisposalReason("");
                                setDisposalAmountStr("0.00");
                              }}
                            >
                              <ArchiveX className="h-3.5 w-3.5" />
                              Baja
                            </Button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              {row.asset.disposalDate
                                ? formatHondurasDate(row.asset.disposalDate)
                                : "—"}
                            </span>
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

      {/* Dialog Registrar Activo Fijo */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Registrar activo fijo</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Código de inventario *</Label>
                <Input
                  className="font-mono uppercase"
                  value={assetCode}
                  onChange={(e) => setAssetCode(e.target.value)}
                  placeholder="AF-COMP-003"
                />
              </div>
              <div className="space-y-1">
                <Label>Categoría SAR *</Label>
                <Select
                  value={category}
                  onValueChange={(v) => handleCategoryChange(v as FixedAssetCategoryCode)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FIXED_ASSET_CATEGORY_LIST.map((cat) => (
                      <SelectItem key={cat.code} value={cat.code}>
                        {cat.name}{" "}
                        {cat.depreciable
                          ? `(${(cat.annualRateBps / 100).toFixed(1).replace(/\.0$/, "")}% · ${cat.defaultUsefulLifeYears}a)`
                          : "(0%)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Descripción del bien *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Impresora fiscal y computadora caja 002"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Fecha adquisición *</Label>
                <Input
                  type="date"
                  value={acquisitionDate}
                  onChange={(e) => setAcquisitionDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Costo histórico (L) *</Label>
                <Input
                  value={costStr}
                  onChange={(e) => setCostStr(e.target.value)}
                  placeholder="25000.00"
                />
              </div>
              <div className="space-y-1">
                <Label>Vida útil (años)</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!FIXED_ASSET_CATEGORIES[category].depreciable}
                  value={usefulLifeStr}
                  onChange={(e) => setUsefulLifeStr(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">
                  Valor residual (L) — defecto 1 %
                  {defaultResidualPreviewCents !== null
                    ? ` (${formatLempiras(defaultResidualPreviewCents)})`
                    : ""}
                </Label>
                <Input
                  value={residualStr}
                  onChange={(e) => setResidualStr(e.target.value)}
                  placeholder="Automático 1%"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Ubicación</Label>
                <Input value={location} onChange={(e) => setLocation(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Serie / Placa</Label>
                <Input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Proveedor</Label>
                <Input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Factura respaldo</Label>
                <Input
                  className="font-mono text-xs"
                  value={invoiceReference}
                  onChange={(e) => setInvoiceReference(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Notas</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCreate}>
              {saving ? "Guardando..." : "Registrar activo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Dar de Baja */}
      <Dialog open={!!disposeTarget} onOpenChange={(o) => !o && setDisposeTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dar de baja activo fijo</DialogTitle>
            <DialogDescription>
              {disposeTarget &&
                `${disposeTarget.asset.assetCode} · ${disposeTarget.asset.name} · Valor actual en libros: ${formatLempiras(disposeTarget.evaluation.netBookValueCents)}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Fecha de baja *</Label>
                <Input
                  type="date"
                  value={disposalDate}
                  onChange={(e) => setDisposalDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Valor venta / rescate (L)</Label>
                <Input
                  value={disposalAmountStr}
                  onChange={(e) => setDisposalAmountStr(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Motivo de baja *</Label>
              <Textarea
                rows={2}
                value={disposalReason}
                onChange={(e) => setDisposalReason(e.target.value)}
                placeholder="Venta, obsolescencia, daño irreparable..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisposeTarget(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={saving} onClick={handleDispose}>
              {saving ? "Procesando..." : "Confirmar baja"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
