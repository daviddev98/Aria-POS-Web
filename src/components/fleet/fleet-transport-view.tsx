"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Fuel,
  Gauge,
  MapPin,
  Pencil,
  Play,
  Plus,
  Receipt,
  Route,
  Truck,
  Wallet,
  Wrench,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  createFleetMaintenanceAction,
  createFleetTripAction,
  createFleetUnitAction,
  recordFleetExpenseAction,
  updateFleetMaintenanceStatusAction,
  updateFleetUnitStatusAction,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  FLEET_EXPENSE_CATEGORY_LABELS,
  FLEET_FUEL_TYPE_LABELS,
  FLEET_UNIT_STATUS_LABELS,
  FLEET_UNIT_TYPE_LABELS,
  FleetExpenseCategory,
  FleetFuelType,
  FleetOverviewSummary,
  FleetTripStatus,
  FleetUnitStatus,
  FleetUnitType,
  formatMilliGallons,
  MAINTENANCE_STATUS_LABELS,
  MAINTENANCE_TYPE_LABELS,
  MaintenanceAlertLevel,
  MaintenanceStatus,
  MaintenanceType,
  parseGallonsToMilli,
  UnitPerformanceMetrics,
} from "@/domain/fleet/transport";
import { formatHondurasDate } from "@/domain/sar/dates";
import { addMoney, formatLempiras, lempirasToCents, subtractMoney } from "@/domain/sar/money";

interface FleetUnitItem {
  id: string;
  unitCode: string;
  plateNumber: string;
  unitType: FleetUnitType;
  brand: string;
  model: string;
  year: number;
  vin: string | null;
  assignedDriver: string | null;
  fuelType: FleetFuelType;
  odometerKm: number;
  maintenanceIntervalKm: number;
  lastMaintenanceKm: number;
  lastMaintenanceDate: string | null;
  status: FleetUnitStatus;
  notes: string | null;
  performance: UnitPerformanceMetrics;
}

interface FleetMaintenanceItem {
  id: string;
  fleetUnitId: string;
  unitCode: string;
  plateNumber: string;
  maintenanceType: MaintenanceType;
  status: MaintenanceStatus;
  scheduledDate: string;
  completedDate: string | null;
  odometerKm: number;
  nextDueKm: number | null;
  workshopName: string | null;
  invoiceReference: string | null;
  partsCostCents: number;
  laborCostCents: number;
  totalCostCents: number;
  description: string;
  notes: string | null;
  userName: string;
}

interface FleetTripItem {
  id: string;
  tripCode: string;
  fleetUnitId: string;
  unitCode: string;
  plateNumber: string;
  driverName: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate: string | null;
  status: FleetTripStatus;
  startOdometerKm: number;
  endOdometerKm: number;
  distanceKm: number;
  cargoDescription: string | null;
  fuelGallonsMilli: number;
  fuelCostCents: number;
  perDiemCents: number;
  tollsCents: number;
  otherExpensesCents: number;
  freightRevenueCents: number;
  notes: string | null;
  userName: string;
}

interface FleetExpenseItem {
  id: string;
  fleetUnitId: string;
  unitCode: string;
  plateNumber: string;
  tripCode: string | null;
  expenseDate: string;
  category: FleetExpenseCategory;
  driverName: string | null;
  reference: string | null;
  description: string;
  amountCents: number;
  fuelGallonsMilli: number;
  notes: string | null;
  userName: string;
}

const ALERT_BADGE_CLASS: Record<MaintenanceAlertLevel, string> = {
  AL_DIA: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PROXIMO: "border-amber-200 bg-amber-50 text-amber-800",
  VENCIDO: "border-red-300 bg-red-50 text-red-800",
};

const MAINT_STATUS_CLASS: Record<MaintenanceStatus, string> = {
  PROGRAMADO: "border-sky-200 bg-sky-50 text-sky-800",
  EN_PROCESO: "border-amber-200 bg-amber-50 text-amber-800",
  COMPLETADO: "border-emerald-200 bg-emerald-50 text-emerald-700",
  CANCELADO: "border-slate-300 bg-slate-100 text-slate-600",
};

function parseCentsSafe(raw: string): number {
  const cleaned = raw.trim();
  if (!cleaned) return 0;
  return lempirasToCents(cleaned);
}

export function FleetTransportView({
  defaultDateIso,
  units,
  overview,
  maintenances,
  trips,
  expenses,
}: {
  defaultDateIso: string;
  units: FleetUnitItem[];
  overview: FleetOverviewSummary;
  maintenances: FleetMaintenanceItem[];
  trips: FleetTripItem[];
  expenses: FleetExpenseItem[];
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [selectedUnitId, setSelectedUnitId] = useState<string>("ALL");
  const [maintTypeFilter, setMaintTypeFilter] = useState<"TODOS" | MaintenanceType>("TODOS");
  const [maintStatusFilter, setMaintStatusFilter] = useState<"TODOS" | MaintenanceStatus>("TODOS");
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<
    "TODOS" | FleetExpenseCategory
  >("TODOS");

  const [saving, setSaving] = useState(false);

  // Modal Nueva Unidad
  const [unitOpen, setUnitOpen] = useState(false);
  const [uCode, setUCode] = useState(() => `CAB-00${units.length + 1}`);
  const [uPlate, setUPlate] = useState("");
  const [uType, setUType] = useState<FleetUnitType>("CABEZAL");
  const [uBrand, setUBrand] = useState("");
  const [uModel, setUModel] = useState("");
  const [uYear, setUYear] = useState("2023");
  const [uVin, setUVin] = useState("");
  const [uDriver, setUDriver] = useState("");
  const [uFuel, setUFuel] = useState<FleetFuelType>("DIESEL");
  const [uOdo, setUOdo] = useState("0");
  const [uInterval, setUInterval] = useState("10000");
  const [uNotes, setUNotes] = useState("");

  // Modal Editar Estado / Odómetro Unidad
  const [editUnitTarget, setEditUnitTarget] = useState<FleetUnitItem | null>(null);
  const [editStatus, setEditStatus] = useState<FleetUnitStatus>("ACTIVA");
  const [editOdo, setEditOdo] = useState("0");
  const [editDriver, setEditDriver] = useState("");

  // Modal Nuevo Mantenimiento
  const [maintOpen, setMaintOpen] = useState(false);
  const [mUnitId, setMUnitId] = useState<string>(units[0]?.id ?? "");
  const [mType, setMType] = useState<MaintenanceType>("PREVENTIVO");
  const [mStatus, setMStatus] = useState<MaintenanceStatus>("PROGRAMADO");
  const [mDate, setMDate] = useState(defaultDateIso);
  const [mOdo, setMOdo] = useState("0");
  const [mWorkshop, setMWorkshop] = useState("");
  const [mInvoice, setMInvoice] = useState("");
  const [mPartsStr, setMPartsStr] = useState("0.00");
  const [mLaborStr, setMLaborStr] = useState("0.00");
  const [mDescription, setMDescription] = useState("");
  const [mNotes, setMNotes] = useState("");

  // Modal Completar Mantenimiento
  const [completeTarget, setCompleteTarget] = useState<FleetMaintenanceItem | null>(null);
  const [cDate, setCDate] = useState(defaultDateIso);
  const [cOdo, setCOdo] = useState("0");
  const [cPartsStr, setCPartsStr] = useState("0.00");
  const [cLaborStr, setCLaborStr] = useState("0.00");
  const [cInvoice, setCInvoice] = useState("");

  // Modal Nuevo Viaje / Ruta
  const [tripOpen, setTripOpen] = useState(false);
  const [tUnitId, setTUnitId] = useState<string>(units[0]?.id ?? "");
  const [tDriver, setTDriver] = useState("");
  const [tOrigin, setTOrigin] = useState("");
  const [tDest, setTDest] = useState("");
  const [tDepDate, setTDepDate] = useState(defaultDateIso);
  const [tRetDate, setTRetDate] = useState(defaultDateIso);
  const [tStartKm, setTStartKm] = useState("0");
  const [tEndKm, setTEndKm] = useState("0");
  const [tCargo, setTCargo] = useState("");
  const [tFuelGal, setTFuelGal] = useState("0");
  const [tFuelCost, setTFuelCost] = useState("0.00");
  const [tPerDiem, setTPerDiem] = useState("0.00");
  const [tTolls, setTTolls] = useState("0.00");
  const [tOther, setTOther] = useState("0.00");
  const [tRevenue, setTRevenue] = useState("0.00");
  const [tNotes, setTNotes] = useState("");

  // Modal Nuevo Viático / Gasto Operativo
  const [expOpen, setExpOpen] = useState(false);
  const [eUnitId, setEUnitId] = useState<string>(units[0]?.id ?? "");
  const [eDate, setEDate] = useState(defaultDateIso);
  const [eCategory, setECategory] = useState<FleetExpenseCategory>("VIATICOS");
  const [eDriver, setEDriver] = useState("");
  const [eRef, setERef] = useState("");
  const [eDescription, setEDescription] = useState("");
  const [eAmountStr, setEAmountStr] = useState("");
  const [eFuelGal, setEFuelGal] = useState("0");

  // Filtros aplicados por unidad seleccionada
  const filteredUnits = useMemo(
    () => (selectedUnitId === "ALL" ? units : units.filter((u) => u.id === selectedUnitId)),
    [units, selectedUnitId],
  );

  const filteredMaintenances = useMemo(() => {
    return maintenances.filter((m) => {
      if (selectedUnitId !== "ALL" && m.fleetUnitId !== selectedUnitId) return false;
      if (maintTypeFilter !== "TODOS" && m.maintenanceType !== maintTypeFilter) return false;
      if (maintStatusFilter !== "TODOS" && m.status !== maintStatusFilter) return false;
      return true;
    });
  }, [maintenances, selectedUnitId, maintTypeFilter, maintStatusFilter]);

  const filteredTrips = useMemo(() => {
    return trips.filter((t) => selectedUnitId === "ALL" || t.fleetUnitId === selectedUnitId);
  }, [trips, selectedUnitId]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (selectedUnitId !== "ALL" && e.fleetUnitId !== selectedUnitId) return false;
      if (expenseCategoryFilter !== "TODOS" && e.category !== expenseCategoryFilter) return false;
      return true;
    });
  }, [expenses, selectedUnitId, expenseCategoryFilter]);

  // Vista previa en vivo del viaje en modal
  const tripPreview = useMemo(() => {
    const start = Number.parseInt(tStartKm, 10) || 0;
    const end = Number.parseInt(tEndKm, 10) || 0;
    const km = Math.max(0, end - start);
    let galMilli = 0;
    let totalCost = 0;
    let revenue = 0;
    try {
      galMilli = parseGallonsToMilli(tFuelGal);
      totalCost = addMoney(
        addMoney(parseCentsSafe(tFuelCost), parseCentsSafe(tPerDiem)),
        addMoney(parseCentsSafe(tTolls), parseCentsSafe(tOther)),
      );
      revenue = parseCentsSafe(tRevenue);
    } catch {
      // ignorar mientras escribe
    }
    const kmPerGal = galMilli > 0 && km > 0 ? ((km * 1000) / galMilli).toFixed(2) : null;
    return { km, kmPerGal, totalCost, netMargin: subtractMoney(revenue, totalCost) };
  }, [tStartKm, tEndKm, tFuelGal, tFuelCost, tPerDiem, tTolls, tOther, tRevenue]);

  const openMaintModal = () => {
    const target =
      (selectedUnitId !== "ALL" ? units.find((u) => u.id === selectedUnitId) : units[0]) ?? null;
    setMUnitId(target?.id ?? "");
    setMOdo(String(target?.odometerKm ?? 0));
    setMType("PREVENTIVO");
    setMStatus("PROGRAMADO");
    setMDate(defaultDateIso);
    setMWorkshop("");
    setMInvoice("");
    setMPartsStr("0.00");
    setMLaborStr("0.00");
    setMDescription("");
    setMNotes("");
    setMaintOpen(true);
  };

  const openTripModal = () => {
    const target =
      (selectedUnitId !== "ALL" ? units.find((u) => u.id === selectedUnitId) : units[0]) ?? null;
    setTUnitId(target?.id ?? "");
    setTDriver(target?.assignedDriver ?? "");
    setTStartKm(String(target?.odometerKm ?? 0));
    setTEndKm(String((target?.odometerKm ?? 0) + 300));
    setTOrigin("");
    setTDest("");
    setTDepDate(defaultDateIso);
    setTRetDate(defaultDateIso);
    setTCargo("");
    setTFuelGal("0");
    setTFuelCost("0.00");
    setTPerDiem("0.00");
    setTTolls("0.00");
    setTOther("0.00");
    setTRevenue("0.00");
    setTNotes("");
    setTripOpen(true);
  };

  const openExpModal = () => {
    const target =
      (selectedUnitId !== "ALL" ? units.find((u) => u.id === selectedUnitId) : units[0]) ?? null;
    setEUnitId(target?.id ?? "");
    setEDriver(target?.assignedDriver ?? "");
    setEDate(defaultDateIso);
    setECategory("VIATICOS");
    setERef("");
    setEDescription("");
    setEAmountStr("");
    setEFuelGal("0");
    setExpOpen(true);
  };

  const handleCreateUnit = async () => {
    setSaving(true);
    const res = await createFleetUnitAction({
      userId: activeUser.id,
      unitCode: uCode,
      plateNumber: uPlate,
      unitType: uType,
      brand: uBrand,
      model: uModel,
      year: Number.parseInt(uYear, 10) || 2023,
      vin: uVin.trim() || null,
      assignedDriver: uDriver.trim() || null,
      fuelType: uType === "TRAILER" ? "NO_APLICA" : uFuel,
      odometerKm: Number.parseInt(uOdo, 10) || 0,
      maintenanceIntervalKm: Number.parseInt(uInterval, 10) || 10000,
      lastMaintenanceKm: Number.parseInt(uOdo, 10) || 0,
      notes: uNotes.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Unidad ${res.data.unitCode} registrada.`);
    setUnitOpen(false);
    setUPlate("");
    setUBrand("");
    setUModel("");
    setUVin("");
    setUDriver("");
    setUNotes("");
    router.refresh();
  };

  const handleUpdateUnit = async () => {
    if (!editUnitTarget) return;
    setSaving(true);
    const res = await updateFleetUnitStatusAction({
      fleetUnitId: editUnitTarget.id,
      userId: activeUser.id,
      status: editStatus,
      odometerKm: Number.parseInt(editOdo, 10) || editUnitTarget.odometerKm,
      assignedDriver: editDriver.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Unidad actualizada.");
    setEditUnitTarget(null);
    router.refresh();
  };

  const handleCreateMaint = async () => {
    let partsCostCents = 0;
    let laborCostCents = 0;
    try {
      partsCostCents = parseCentsSafe(mPartsStr);
      laborCostCents = parseCentsSafe(mLaborStr);
    } catch {
      toast.error("Revise los montos de repuestos y mano de obra.");
      return;
    }

    setSaving(true);
    const res = await createFleetMaintenanceAction({
      fleetUnitId: mUnitId,
      userId: activeUser.id,
      maintenanceType: mType,
      status: mStatus,
      scheduledDate: mDate,
      completedDate: mStatus === "COMPLETADO" ? mDate : null,
      odometerKm: Number.parseInt(mOdo, 10) || 0,
      workshopName: mWorkshop.trim() || null,
      invoiceReference: mInvoice.trim() || null,
      partsCostCents,
      laborCostCents,
      description: mDescription,
      notes: mNotes.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Orden de mantenimiento registrada.");
    setMaintOpen(false);
    router.refresh();
  };

  const handleQuickMaintStatus = async (m: FleetMaintenanceItem, status: MaintenanceStatus) => {
    setSaving(true);
    const res = await updateFleetMaintenanceStatusAction({
      maintenanceId: m.id,
      userId: activeUser.id,
      status,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Mantenimiento actualizado a ${MAINTENANCE_STATUS_LABELS[status]}.`);
    router.refresh();
  };

  const handleCompleteMaint = async () => {
    if (!completeTarget) return;
    let partsCostCents = 0;
    let laborCostCents = 0;
    try {
      partsCostCents = parseCentsSafe(cPartsStr);
      laborCostCents = parseCentsSafe(cLaborStr);
    } catch {
      toast.error("Revise los costos finales ingresados.");
      return;
    }

    setSaving(true);
    const res = await updateFleetMaintenanceStatusAction({
      maintenanceId: completeTarget.id,
      userId: activeUser.id,
      status: "COMPLETADO",
      completedDate: cDate,
      odometerKm: Number.parseInt(cOdo, 10) || completeTarget.odometerKm,
      partsCostCents,
      laborCostCents,
      invoiceReference: cInvoice.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Mantenimiento completado y unidad actualizada.");
    setCompleteTarget(null);
    router.refresh();
  };

  const handleCreateTrip = async () => {
    let fuelGallonsMilli = 0;
    let fuelCostCents = 0;
    let perDiemCents = 0;
    let tollsCents = 0;
    let otherExpensesCents = 0;
    let freightRevenueCents = 0;
    try {
      fuelGallonsMilli = parseGallonsToMilli(tFuelGal);
      fuelCostCents = parseCentsSafe(tFuelCost);
      perDiemCents = parseCentsSafe(tPerDiem);
      tollsCents = parseCentsSafe(tTolls);
      otherExpensesCents = parseCentsSafe(tOther);
      freightRevenueCents = parseCentsSafe(tRevenue);
    } catch {
      toast.error("Revise los galones o montos ingresados.");
      return;
    }

    setSaving(true);
    const res = await createFleetTripAction({
      fleetUnitId: tUnitId,
      userId: activeUser.id,
      driverName: tDriver,
      origin: tOrigin,
      destination: tDest,
      departureDate: tDepDate,
      returnDate: tRetDate || null,
      status: "COMPLETADO",
      startOdometerKm: Number.parseInt(tStartKm, 10) || 0,
      endOdometerKm: Number.parseInt(tEndKm, 10) || 0,
      cargoDescription: tCargo.trim() || null,
      fuelGallonsMilli,
      fuelCostCents,
      perDiemCents,
      tollsCents,
      otherExpensesCents,
      freightRevenueCents,
      notes: tNotes.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Viaje ${res.data.tripCode} registrado.`);
    setTripOpen(false);
    router.refresh();
  };

  const handleRecordExpense = async () => {
    let amountCents = 0;
    let fuelGallonsMilli = 0;
    try {
      amountCents = lempirasToCents(eAmountStr);
      fuelGallonsMilli = eCategory === "COMBUSTIBLE" ? parseGallonsToMilli(eFuelGal) : 0;
    } catch {
      toast.error("Revise el monto o galones ingresados.");
      return;
    }

    setSaving(true);
    const res = await recordFleetExpenseAction({
      fleetUnitId: eUnitId,
      userId: activeUser.id,
      expenseDate: eDate,
      category: eCategory,
      driverName: eDriver.trim() || null,
      reference: eRef.trim() || null,
      description: eDescription,
      amountCents,
      fuelGallonsMilli,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Viático / gasto operativo registrado.");
    setExpOpen(false);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Encabezado y acciones */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Transporte Terrestre y Flota</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
            <a href="/api/exports/fleet">
              <Download className="h-3.5 w-3.5" />
              CSV Flota
            </a>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => setUnitOpen(true)}
          >
            <Truck className="h-3.5 w-3.5" />
            Nueva unidad
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            disabled={units.length === 0}
            onClick={openMaintModal}
          >
            <Wrench className="h-3.5 w-3.5" />
            Mantenimiento
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            disabled={units.length === 0}
            onClick={openExpModal}
          >
            <Wallet className="h-3.5 w-3.5" />
            Viático / Gasto
          </Button>
          <Button
            size="sm"
            className="gap-1.5 text-xs"
            disabled={units.length === 0}
            onClick={openTripModal}
          >
            <Plus className="h-3.5 w-3.5" />
            Registrar viaje
          </Button>
        </div>
      </div>

      {/* KPIs Consolidados */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="flota-kpis">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Flota activa / taller
            </CardTitle>
            {overview.overdueMaintenanceUnits > 0 && (
              <Badge variant="destructive" className="gap-1 text-[10px]">
                <AlertTriangle className="h-3 w-3" />
                {overview.overdueMaintenanceUnits} vencida(s)
              </Badge>
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {overview.activeUnits} / {overview.totalUnits}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              En taller: {overview.inMaintenanceUnits} · Recorrido:{" "}
              {overview.totalDistanceKm.toLocaleString("es-HN")} km
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Costo de mantenimientos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-amber-700">
              {formatLempiras(overview.totalMaintenanceCostCents)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Preventivos, correctivos, llantas e IHTT
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Viáticos y operación de ruta
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {formatLempiras(
                addMoney(
                  addMoney(overview.totalFuelCostCents, overview.totalPerDiemCostCents),
                  overview.totalTollsAndOtherCents,
                ),
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Viáticos: {formatLempiras(overview.totalPerDiemCostCents)} · Comb.:{" "}
              {formatLempiras(overview.totalFuelCostCents)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Rendimiento y costo / km
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-primary">
              {overview.averageKmPerGallon !== null
                ? `${overview.averageKmPerGallon.toFixed(2)} km/gal`
                : "N/A"}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Costo/km:{" "}
              {overview.averageCostPerKmCents !== null
                ? formatLempiras(overview.averageCostPerKmCents)
                : "N/A"}{" "}
              · Margen: {formatLempiras(overview.totalNetMarginCents)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Selector de Unidades de Transporte */}
      <div className="space-y-3" data-tour="flota-units">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={selectedUnitId === "ALL" ? "default" : "outline"}
            className="h-7 text-xs"
            onClick={() => setSelectedUnitId("ALL")}
          >
            Toda la flota ({units.length})
          </Button>
          {units.map((u) => (
            <Button
              key={u.id}
              size="sm"
              variant={selectedUnitId === u.id ? "default" : "outline"}
              className="h-7 font-mono text-xs"
              onClick={() => setSelectedUnitId(u.id)}
            >
              {u.unitCode} · {u.plateNumber}
            </Button>
          ))}
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {units.map((u) => {
            const p = u.performance;
            const isSelected = selectedUnitId === u.id;
            return (
              <Card
                key={u.id}
                onClick={() => setSelectedUnitId(isSelected ? "ALL" : u.id)}
                className={`cursor-pointer transition-all ${
                  isSelected
                    ? "border-primary ring-2 ring-primary/20"
                    : "hover:border-muted-foreground/40"
                }`}
              >
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {u.unitCode}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {FLEET_UNIT_TYPE_LABELS[u.unitType].split(" ")[0]}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${ALERT_BADGE_CLASS[p.maintenanceAlert.level]}`}
                      >
                        {p.maintenanceAlert.level === "AL_DIA"
                          ? "Al día"
                          : p.maintenanceAlert.level === "PROXIMO"
                            ? "Próx. mant."
                            : "Vencido"}
                      </Badge>
                    </div>
                    <CardTitle className="mt-1.5 truncate text-sm">
                      {u.brand} {u.model} ({u.year})
                    </CardTitle>
                    <p className="truncate text-xs text-muted-foreground">
                      Placa {u.plateNumber}
                      {u.assignedDriver ? ` · ${u.assignedDriver}` : ""}
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 shrink-0"
                    aria-label="Editar unidad"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditUnitTarget(u);
                      setEditStatus(u.status);
                      setEditOdo(String(u.odometerKm));
                      setEditDriver(u.assignedDriver ?? "");
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                </CardHeader>

                <CardContent className="space-y-1.5 pt-0 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Odómetro</span>
                    <span className="font-mono font-semibold">
                      {u.odometerKm.toLocaleString("es-HN")} km
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Rendimiento</span>
                    <span className="font-semibold tabular-nums text-primary">
                      {p.kmPerGallon !== null ? `${p.kmPerGallon.toFixed(2)} km/gal` : "Remolque"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Costo total</span>
                    <span className="font-bold tabular-nums">{formatLempiras(p.totalCostCents)}</span>
                  </div>
                  <p className="truncate pt-0.5 text-[11px] text-muted-foreground">
                    {p.maintenanceAlert.message}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Pestañas Operativas y de Rendimiento */}
      <Tabs defaultValue="mantenimientos" className="space-y-4" data-tour="flota-tabs">
        <TabsList className="flex-wrap">
          <TabsTrigger value="mantenimientos" className="gap-1.5">
            <Wrench className="h-4 w-4" />
            Mantenimientos ({filteredMaintenances.length})
          </TabsTrigger>
          <TabsTrigger value="viajes" className="gap-1.5">
            <Route className="h-4 w-4" />
            Viajes y Rutas ({filteredTrips.length})
          </TabsTrigger>
          <TabsTrigger value="viaticos" className="gap-1.5">
            <Receipt className="h-4 w-4" />
            Viáticos y Gastos ({filteredExpenses.length})
          </TabsTrigger>
          <TabsTrigger value="rendimiento" className="gap-1.5">
            <Gauge className="h-4 w-4" />
            Rendimiento por Unidad
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: MANTENIMIENTOS */}
        <TabsContent value="mantenimientos" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="text-base">Seguimiento de mantenimientos y taller</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Select
                    value={maintTypeFilter}
                    onValueChange={(v) => setMaintTypeFilter(v as "TODOS" | MaintenanceType)}
                  >
                    <SelectTrigger className="h-8 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Todos los tipos</SelectItem>
                      <SelectItem value="PREVENTIVO">Preventivo</SelectItem>
                      <SelectItem value="CORRECTIVO">Correctivo</SelectItem>
                      <SelectItem value="LLANTAS">Llantas</SelectItem>
                      <SelectItem value="INSPECCION">Inspección / IHTT</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={maintStatusFilter}
                    onValueChange={(v) => setMaintStatusFilter(v as "TODOS" | MaintenanceStatus)}
                  >
                    <SelectTrigger className="h-8 w-36 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Todos los estados</SelectItem>
                      <SelectItem value="PROGRAMADO">Programados</SelectItem>
                      <SelectItem value="EN_PROCESO">En proceso</SelectItem>
                      <SelectItem value="COMPLETADO">Completados</SelectItem>
                      <SelectItem value="CANCELADO">Cancelados</SelectItem>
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
                      <TableHead>Unidad</TableHead>
                      <TableHead>Tipo y detalle</TableHead>
                      <TableHead>Fecha / Km</TableHead>
                      <TableHead>Taller / Factura</TableHead>
                      <TableHead className="text-right">Repuestos</TableHead>
                      <TableHead className="text-right">Mano obra</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredMaintenances.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                          No hay órdenes de mantenimiento con los filtros seleccionados.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredMaintenances.map((m) => (
                        <TableRow
                          key={m.id}
                          className={m.status === "CANCELADO" ? "opacity-55" : undefined}
                        >
                          <TableCell className="whitespace-nowrap">
                            <p className="font-mono text-xs font-bold">{m.unitCode}</p>
                            <p className="text-[11px] text-muted-foreground">{m.plateNumber}</p>
                          </TableCell>
                          <TableCell className="max-w-xs">
                            <Badge variant="secondary" className="mb-1 text-[10px]">
                              {MAINTENANCE_TYPE_LABELS[m.maintenanceType].split(" ")[0]}
                            </Badge>
                            <p className="text-xs font-medium">{m.description}</p>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs">
                            <p>{formatHondurasDate(m.completedDate ?? m.scheduledDate)}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {m.odometerKm.toLocaleString("es-HN")} km
                            </p>
                          </TableCell>
                          <TableCell className="text-xs">
                            <p>{m.workshopName ?? "—"}</p>
                            {m.invoiceReference && (
                              <p className="font-mono text-[10px] text-muted-foreground">
                                {m.invoiceReference}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(m.partsCostCents)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(m.laborCostCents)}
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold tabular-nums">
                            {formatLempiras(m.totalCostCents)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${MAINT_STATUS_CLASS[m.status]}`}
                            >
                              {MAINTENANCE_STATUS_LABELS[m.status]}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              {m.status === "PROGRAMADO" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  disabled={saving}
                                  onClick={() => handleQuickMaintStatus(m, "EN_PROCESO")}
                                >
                                  <Play className="h-3 w-3" />
                                  Iniciar
                                </Button>
                              )}
                              {(m.status === "PROGRAMADO" || m.status === "EN_PROCESO") && (
                                <>
                                  <Button
                                    size="sm"
                                    className="h-7 gap-1 px-2 text-[11px]"
                                    onClick={() => {
                                      setCompleteTarget(m);
                                      setCDate(defaultDateIso);
                                      setCOdo(String(m.odometerKm));
                                      setCPartsStr((m.partsCostCents / 100).toFixed(2));
                                      setCLaborStr((m.laborCostCents / 100).toFixed(2));
                                      setCInvoice(m.invoiceReference ?? "");
                                    }}
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    Completar
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                    aria-label="Cancelar mantenimiento"
                                    disabled={saving}
                                    onClick={() => handleQuickMaintStatus(m, "CANCELADO")}
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              )}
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
        </TabsContent>

        {/* TAB 2: VIAJES Y RUTAS */}
        <TabsContent value="viajes">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Bitácora de viajes, combustible, viáticos y fletes
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Viaje / Fecha</TableHead>
                      <TableHead>Unidad / Motorista</TableHead>
                      <TableHead>Ruta y carga</TableHead>
                      <TableHead className="text-right">Km</TableHead>
                      <TableHead className="text-right">Combustible</TableHead>
                      <TableHead className="text-right">Viáticos</TableHead>
                      <TableHead className="text-right">Peajes / Otros</TableHead>
                      <TableHead className="text-right">Flete</TableHead>
                      <TableHead className="text-right">Margen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTrips.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                          No hay viajes registrados para esta selección.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredTrips.map((t) => {
                        const opCost = addMoney(
                          addMoney(t.fuelCostCents, t.perDiemCents),
                          addMoney(t.tollsCents, t.otherExpensesCents),
                        );
                        const margin = subtractMoney(t.freightRevenueCents, opCost);
                        const tripKmGal =
                          t.fuelGallonsMilli > 0 && t.distanceKm > 0
                            ? ((t.distanceKm * 1000) / t.fuelGallonsMilli).toFixed(2)
                            : null;
                        return (
                          <TableRow key={t.id}>
                            <TableCell className="whitespace-nowrap">
                              <p className="font-mono text-xs font-bold text-primary">
                                {t.tripCode}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {formatHondurasDate(t.departureDate)}
                              </p>
                            </TableCell>
                            <TableCell className="text-xs">
                              <p className="font-mono font-semibold">{t.unitCode}</p>
                              <p className="text-muted-foreground">{t.driverName}</p>
                            </TableCell>
                            <TableCell className="max-w-xs text-xs">
                              <p className="flex items-center gap-1 font-medium">
                                <MapPin className="h-3 w-3 shrink-0 text-primary" />
                                {t.origin} → {t.destination}
                              </p>
                              {t.cargoDescription && (
                                <p className="truncate text-[11px] text-muted-foreground">
                                  {t.cargoDescription}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs">
                              {t.distanceKm.toLocaleString("es-HN")}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              <p className="font-medium">{formatLempiras(t.fuelCostCents)}</p>
                              <p className="text-[10px] text-muted-foreground">
                                {formatMilliGallons(t.fuelGallonsMilli)} gal
                                {tripKmGal ? ` · ${tripKmGal} km/g` : ""}
                              </p>
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(t.perDiemCents)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(addMoney(t.tollsCents, t.otherExpensesCents))}
                            </TableCell>
                            <TableCell className="text-right text-xs font-medium tabular-nums">
                              {formatLempiras(t.freightRevenueCents)}
                            </TableCell>
                            <TableCell
                              className={`text-right text-xs font-bold tabular-nums ${
                                margin >= 0 ? "text-emerald-700" : "text-red-700"
                              }`}
                            >
                              {formatLempiras(margin)}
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

        {/* TAB 3: VIÁTICOS Y GASTOS OPERATIVOS */}
        <TabsContent value="viaticos">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="text-base">
                  Viáticos adicionales, permisos IHTT, seguros y gastos operativos
                </CardTitle>
                <Select
                  value={expenseCategoryFilter}
                  onValueChange={(v) =>
                    setExpenseCategoryFilter(v as "TODOS" | FleetExpenseCategory)
                  }
                >
                  <SelectTrigger className="h-8 w-52 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TODOS">Todas las categorías</SelectItem>
                    <SelectItem value="VIATICOS">Viáticos de motorista</SelectItem>
                    <SelectItem value="COMBUSTIBLE">Combustible directo</SelectItem>
                    <SelectItem value="PEAJES">Peajes y básculas</SelectItem>
                    <SelectItem value="SEGURO_PERMISOS">Seguros y permisos IHTT</SelectItem>
                    <SelectItem value="CARGA_DESCARGA">Carga y descarga</SelectItem>
                    <SelectItem value="OTRO_OPERATIVO">Otros operativos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Unidad</TableHead>
                      <TableHead>Categoría</TableHead>
                      <TableHead>Descripción</TableHead>
                      <TableHead>Motorista / Ref.</TableHead>
                      <TableHead className="text-right">Monto (L)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredExpenses.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                          No hay gastos operativos directos registrados.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredExpenses.map((e) => (
                        <TableRow key={e.id}>
                          <TableCell className="whitespace-nowrap text-xs">
                            {formatHondurasDate(e.expenseDate)}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold">
                            {e.unitCode}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="text-[10px]">
                              {FLEET_EXPENSE_CATEGORY_LABELS[e.category]}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs">
                            <p className="font-medium">{e.description}</p>
                            {e.fuelGallonsMilli > 0 && (
                              <p className="text-[11px] text-muted-foreground">
                                {formatMilliGallons(e.fuelGallonsMilli)} galones
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {e.driverName ?? "—"}
                            {e.reference ? ` · ${e.reference}` : ""}
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold tabular-nums">
                            {formatLempiras(e.amountCents)}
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

        {/* TAB 4: RENDIMIENTO COMPARATIVO POR UNIDAD */}
        <TabsContent value="rendimiento">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Análisis de costos operativos, rendimiento km/galón y rentabilidad por unidad
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Unidad</TableHead>
                      <TableHead className="text-right">Viajes / Km</TableHead>
                      <TableHead className="text-right">km / gal</TableHead>
                      <TableHead className="text-right">Mantenimiento</TableHead>
                      <TableHead className="text-right">Combustible</TableHead>
                      <TableHead className="text-right">Viáticos</TableHead>
                      <TableHead className="text-right">Peajes y Otros</TableHead>
                      <TableHead className="text-right">Costo Total</TableHead>
                      <TableHead className="text-right">Costo / km</TableHead>
                      <TableHead className="text-right">Ingresos Fletes</TableHead>
                      <TableHead className="text-right">Margen Neto</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredUnits.map((u) => {
                      const p = u.performance;
                      return (
                        <TableRow key={u.id}>
                          <TableCell className="whitespace-nowrap">
                            <p className="font-mono text-xs font-bold">{p.unitCode}</p>
                            <p className="text-[11px] text-muted-foreground">{p.plateNumber}</p>
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            <p className="font-medium">{p.totalDistanceKm.toLocaleString("es-HN")} km</p>
                            <p className="text-[10px] text-muted-foreground">{p.tripCount} viaje(s)</p>
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold tabular-nums text-primary">
                            {p.kmPerGallon !== null ? `${p.kmPerGallon.toFixed(2)}` : "N/A"}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(p.maintenanceCostCents)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(p.fuelCostCents)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(p.perDiemCostCents)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(addMoney(p.tollsCostCents, p.otherOperatingCostCents))}
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold tabular-nums">
                            {formatLempiras(p.totalCostCents)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold">
                            {p.costPerKmCents !== null ? formatLempiras(p.costPerKmCents) : "—"}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(p.totalRevenueCents)}
                          </TableCell>
                          <TableCell
                            className={`text-right text-xs font-bold tabular-nums ${
                              p.netMarginCents >= 0 ? "text-emerald-700" : "text-red-700"
                            }`}
                          >
                            <p>{formatLempiras(p.netMarginCents)}</p>
                            {p.marginPercent !== null && (
                              <p className="text-[10px] font-normal">{p.marginPercent}%</p>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog Nueva Unidad */}
      <Dialog open={unitOpen} onOpenChange={setUnitOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nueva unidad de transporte</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Código *</Label>
                <Input className="font-mono" value={uCode} onChange={(e) => setUCode(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Placa *</Label>
                <Input
                  className="font-mono"
                  value={uPlate}
                  onChange={(e) => setUPlate(e.target.value)}
                  placeholder="AAN-5010"
                />
              </div>
              <div className="space-y-1">
                <Label>Tipo *</Label>
                <Select value={uType} onValueChange={(v) => setUType(v as FleetUnitType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(FLEET_UNIT_TYPE_LABELS) as FleetUnitType[]).map((t) => (
                      <SelectItem key={t} value={t}>
                        {FLEET_UNIT_TYPE_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Marca *</Label>
                <Input value={uBrand} onChange={(e) => setUBrand(e.target.value)} placeholder="Kenworth" />
              </div>
              <div className="space-y-1">
                <Label>Modelo *</Label>
                <Input value={uModel} onChange={(e) => setUModel(e.target.value)} placeholder="T680" />
              </div>
              <div className="space-y-1">
                <Label>Año *</Label>
                <Input type="number" value={uYear} onChange={(e) => setUYear(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Motorista asignado</Label>
                <Input value={uDriver} onChange={(e) => setUDriver(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Combustible</Label>
                <Select
                  value={uType === "TRAILER" ? "NO_APLICA" : uFuel}
                  onValueChange={(v) => setUFuel(v as FleetFuelType)}
                  disabled={uType === "TRAILER"}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(FLEET_FUEL_TYPE_LABELS) as FleetFuelType[]).map((f) => (
                      <SelectItem key={f} value={f}>
                        {FLEET_FUEL_TYPE_LABELS[f]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Odómetro actual (km)</Label>
                <Input type="number" value={uOdo} onChange={(e) => setUOdo(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Intervalo mant. (km)</Label>
                <Input
                  type="number"
                  value={uInterval}
                  onChange={(e) => setUInterval(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>VIN / Serie</Label>
                <Input className="font-mono text-xs" value={uVin} onChange={(e) => setUVin(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Notas</Label>
              <Textarea rows={2} value={uNotes} onChange={(e) => setUNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUnitOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCreateUnit}>
              {saving ? "Guardando..." : "Crear unidad"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Editar Unidad */}
      <Dialog open={!!editUnitTarget} onOpenChange={(o) => !o && setEditUnitTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Actualizar unidad {editUnitTarget?.unitCode} ({editUnitTarget?.plateNumber})
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>Estado operativo</Label>
              <Select value={editStatus} onValueChange={(v) => setEditStatus(v as FleetUnitStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVA">{FLEET_UNIT_STATUS_LABELS.ACTIVA}</SelectItem>
                  <SelectItem value="EN_MANTENIMIENTO">
                    {FLEET_UNIT_STATUS_LABELS.EN_MANTENIMIENTO}
                  </SelectItem>
                  <SelectItem value="INACTIVA">{FLEET_UNIT_STATUS_LABELS.INACTIVA}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Odómetro actual (km)</Label>
              <Input type="number" value={editOdo} onChange={(e) => setEditOdo(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Motorista asignado</Label>
              <Input value={editDriver} onChange={(e) => setEditDriver(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditUnitTarget(null)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleUpdateUnit}>
              {saving ? "Guardando..." : "Guardar cambios"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Nuevo Mantenimiento */}
      <Dialog open={maintOpen} onOpenChange={setMaintOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Registrar orden de mantenimiento</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Unidad *</Label>
                <Select
                  value={mUnitId}
                  onValueChange={(v) => {
                    setMUnitId(v);
                    const found = units.find((u) => u.id === v);
                    if (found) setMOdo(String(found.odometerKm));
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {units.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.unitCode} · {u.plateNumber}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Tipo de servicio *</Label>
                <Select value={mType} onValueChange={(v) => setMType(v as MaintenanceType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PREVENTIVO">Preventivo</SelectItem>
                    <SelectItem value="CORRECTIVO">Correctivo</SelectItem>
                    <SelectItem value="LLANTAS">Llantas y alineación</SelectItem>
                    <SelectItem value="INSPECCION">Inspección / IHTT</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Estado *</Label>
                <Select value={mStatus} onValueChange={(v) => setMStatus(v as MaintenanceStatus)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PROGRAMADO">Programado</SelectItem>
                    <SelectItem value="EN_PROCESO">En proceso (taller)</SelectItem>
                    <SelectItem value="COMPLETADO">Completado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Fecha *</Label>
                <Input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Odómetro (km) *</Label>
                <Input type="number" value={mOdo} onChange={(e) => setMOdo(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Taller / Proveedor</Label>
                <Input
                  value={mWorkshop}
                  onChange={(e) => setMWorkshop(e.target.value)}
                  placeholder="Ej. Taller Diésel Centroamericano"
                />
              </div>
              <div className="space-y-1">
                <Label>Factura SAR / Orden</Label>
                <Input
                  className="font-mono"
                  value={mInvoice}
                  onChange={(e) => setMInvoice(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Costo repuestos (L)</Label>
                <Input value={mPartsStr} onChange={(e) => setMPartsStr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Costo mano de obra (L)</Label>
                <Input value={mLaborStr} onChange={(e) => setMLaborStr(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Descripción del trabajo *</Label>
              <Textarea
                rows={2}
                value={mDescription}
                onChange={(e) => setMDescription(e.target.value)}
                placeholder="Detalle de cambio de aceite, frenos, llantas o reparación..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMaintOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCreateMaint}>
              {saving ? "Guardando..." : "Registrar orden"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Completar Mantenimiento */}
      <Dialog open={!!completeTarget} onOpenChange={(o) => !o && setCompleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Completar mantenimiento</DialogTitle>
            <DialogDescription>
              {completeTarget && `${completeTarget.unitCode} · ${completeTarget.description}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Fecha de cierre *</Label>
                <Input type="date" value={cDate} onChange={(e) => setCDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Odómetro cierre (km) *</Label>
                <Input type="number" value={cOdo} onChange={(e) => setCOdo(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Repuestos final (L)</Label>
                <Input value={cPartsStr} onChange={(e) => setCPartsStr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Mano de obra final (L)</Label>
                <Input value={cLaborStr} onChange={(e) => setCLaborStr(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Factura SAR / comprobante</Label>
              <Input
                className="font-mono"
                value={cInvoice}
                onChange={(e) => setCInvoice(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompleteTarget(null)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCompleteMaint}>
              {saving ? "Cerrando..." : "Marcar completado"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Nuevo Viaje / Ruta */}
      <Dialog open={tripOpen} onOpenChange={setTripOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Registrar viaje, combustible y viáticos</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Unidad *</Label>
                <Select
                  value={tUnitId}
                  onValueChange={(v) => {
                    setTUnitId(v);
                    const found = units.find((u) => u.id === v);
                    if (found) {
                      setTDriver(found.assignedDriver ?? "");
                      setTStartKm(String(found.odometerKm));
                      setTEndKm(String(found.odometerKm + 300));
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {units.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.unitCode} · {u.plateNumber} ({u.brand})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Motorista *</Label>
                <Input value={tDriver} onChange={(e) => setTDriver(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Origen *</Label>
                <Input
                  value={tOrigin}
                  onChange={(e) => setTOrigin(e.target.value)}
                  placeholder="Ej. Puerto Cortés"
                />
              </div>
              <div className="space-y-1">
                <Label>Destino *</Label>
                <Input
                  value={tDest}
                  onChange={(e) => setTDest(e.target.value)}
                  placeholder="Ej. Tegucigalpa"
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Fecha salida *</Label>
                <Input type="date" value={tDepDate} onChange={(e) => setTDepDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fecha retorno</Label>
                <Input type="date" value={tRetDate} onChange={(e) => setTRetDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Km inicial *</Label>
                <Input
                  type="number"
                  value={tStartKm}
                  onChange={(e) => setTStartKm(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Km final *</Label>
                <Input type="number" value={tEndKm} onChange={(e) => setTEndKm(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Carga transportada / cliente</Label>
              <Input
                value={tCargo}
                onChange={(e) => setTCargo(e.target.value)}
                placeholder="Ej. Contenedor 40' mercadería general"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Galones combustible</Label>
                <Input value={tFuelGal} onChange={(e) => setTFuelGal(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Costo combustible (L)</Label>
                <Input value={tFuelCost} onChange={(e) => setTFuelCost(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Viáticos motorista (L)</Label>
                <Input value={tPerDiem} onChange={(e) => setTPerDiem(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Peajes / básculas (L)</Label>
                <Input value={tTolls} onChange={(e) => setTTolls(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Otros gastos ruta (L)</Label>
                <Input value={tOther} onChange={(e) => setTOther(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Ingreso por flete (L)</Label>
                <Input value={tRevenue} onChange={(e) => setTRevenue(e.target.value)} />
              </div>
            </div>

            {/* Resumen en vivo del viaje */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs tabular-nums">
              <span className="flex items-center gap-1">
                <Fuel className="h-3.5 w-3.5 text-primary" />
                Distancia: <strong>{tripPreview.km} km</strong>
                {tripPreview.kmPerGal ? ` · ${tripPreview.kmPerGal} km/gal` : ""}
              </span>
              <span>
                Costo ruta: <strong>{formatLempiras(tripPreview.totalCost)}</strong> · Margen:{" "}
                <strong className={tripPreview.netMargin >= 0 ? "text-emerald-700" : "text-red-700"}>
                  {formatLempiras(tripPreview.netMargin)}
                </strong>
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTripOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCreateTrip}>
              {saving ? "Registrando..." : "Guardar viaje"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Viático / Gasto Operativo */}
      <Dialog open={expOpen} onOpenChange={setExpOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar viático o gasto operativo</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Unidad *</Label>
                <Select value={eUnitId} onValueChange={setEUnitId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {units.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.unitCode} · {u.plateNumber}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Fecha *</Label>
                <Input type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Categoría *</Label>
              <Select
                value={eCategory}
                onValueChange={(v) => setECategory(v as FleetExpenseCategory)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(FLEET_EXPENSE_CATEGORY_LABELS) as FleetExpenseCategory[]).map(
                    (cat) => (
                      <SelectItem key={cat} value={cat}>
                        {FLEET_EXPENSE_CATEGORY_LABELS[cat]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Monto (L) *</Label>
                <Input
                  value={eAmountStr}
                  onChange={(e) => setEAmountStr(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              {eCategory === "COMBUSTIBLE" ? (
                <div className="space-y-1">
                  <Label>Galones</Label>
                  <Input value={eFuelGal} onChange={(e) => setEFuelGal(e.target.value)} />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label>Referencia / Recibo</Label>
                  <Input value={eRef} onChange={(e) => setERef(e.target.value)} />
                </div>
              )}
            </div>

            <div className="space-y-1">
              <Label>Motorista / Responsable</Label>
              <Input value={eDriver} onChange={(e) => setEDriver(e.target.value)} />
            </div>

            <div className="space-y-1">
              <Label>Concepto *</Label>
              <Input
                value={eDescription}
                onChange={(e) => setEDescription(e.target.value)}
                placeholder="Ej. Viático alimentación ruta San Pedro Sula"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExpOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleRecordExpense}>
              {saving ? "Guardando..." : "Registrar gasto"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
