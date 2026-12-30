import { diffCalendarDays, formatHondurasDate } from "../sar/dates";
import { DomainError } from "../sar/errors";
import { buildCsvDocument } from "../sar/exports";
import {
  addMoney,
  bigIntToSafeCents,
  Cents,
  formatPlainDecimal,
  roundDivHalfUp,
  subtractMoney,
} from "../sar/money";

export type FleetUnitType = "CABEZAL" | "TRAILER" | "CAMION" | "PICKUP" | "CISTERNA";
export type FleetFuelType = "DIESEL" | "GASOLINA" | "NO_APLICA";
export type FleetUnitStatus = "ACTIVA" | "EN_MANTENIMIENTO" | "INACTIVA";

export type MaintenanceType = "PREVENTIVO" | "CORRECTIVO" | "LLANTAS" | "INSPECCION";
export type MaintenanceStatus = "PROGRAMADO" | "EN_PROCESO" | "COMPLETADO" | "CANCELADO";

export type FleetTripStatus = "EN_RUTA" | "COMPLETADO" | "CANCELADO";

export type FleetExpenseCategory =
  | "COMBUSTIBLE"
  | "VIATICOS"
  | "PEAJES"
  | "SEGURO_PERMISOS"
  | "CARGA_DESCARGA"
  | "OTRO_OPERATIVO";

export type MaintenanceAlertLevel = "AL_DIA" | "PROXIMO" | "VENCIDO";

export const FLEET_UNIT_TYPE_LABELS: Readonly<Record<FleetUnitType, string>> = {
  CABEZAL: "Cabezal / Tractocamión",
  TRAILER: "Trailer / Furgón / Rastra",
  CAMION: "Camión de Carga",
  PICKUP: "Pick-up / Reparto",
  CISTERNA: "Cisterna / Tanquero",
};

export const FLEET_FUEL_TYPE_LABELS: Readonly<Record<FleetFuelType, string>> = {
  DIESEL: "Diésel",
  GASOLINA: "Gasolina",
  NO_APLICA: "No aplica (remolque)",
};

export const FLEET_UNIT_STATUS_LABELS: Readonly<Record<FleetUnitStatus, string>> = {
  ACTIVA: "Activa",
  EN_MANTENIMIENTO: "En taller",
  INACTIVA: "Inactiva",
};

export const MAINTENANCE_TYPE_LABELS: Readonly<Record<MaintenanceType, string>> = {
  PREVENTIVO: "Preventivo (aceite/filtros/frenos)",
  CORRECTIVO: "Correctivo / Reparación",
  LLANTAS: "Llantas y alineación",
  INSPECCION: "Inspección técnica / IHTT",
};

export const MAINTENANCE_STATUS_LABELS: Readonly<Record<MaintenanceStatus, string>> = {
  PROGRAMADO: "Programado",
  EN_PROCESO: "En proceso",
  COMPLETADO: "Completado",
  CANCELADO: "Cancelado",
};

export const FLEET_EXPENSE_CATEGORY_LABELS: Readonly<Record<FleetExpenseCategory, string>> = {
  COMBUSTIBLE: "Combustible (diésel / gasolina)",
  VIATICOS: "Viáticos de motorista",
  PEAJES: "Peajes y básculas",
  SEGURO_PERMISOS: "Seguros, matrícula y permisos IHTT",
  CARGA_DESCARGA: "Carga, descarga y estiba",
  OTRO_OPERATIVO: "Otros costos operativos",
};

/** Umbral de alerta previa de mantenimiento preventivo: 1,500 km o 15 días. */
export const MAINTENANCE_WARNING_KM = 1_500;
export const MAINTENANCE_WARNING_DAYS = 15;

export function formatTripCode(year: number, sequence: number): string {
  return `VJ-${year}-${String(sequence).padStart(4, "0")}`;
}

/**
 * Convierte galones en texto decimal (hasta 3 decimales) a milésimas enteras (1000 = 1.000 gal).
 */
export function parseGallonsToMilli(raw: string | number): number {
  const str = typeof raw === "number" ? String(raw) : raw.trim().replace(/,/g, "");
  if (!str) return 0;
  if (!/^\d+(\.\d{1,3})?$/.test(str)) {
    throw new DomainError(
      "INVALID_FLEET_OPERATION",
      `Cantidad de galones inválida: "${raw}". Use un número positivo de hasta 3 decimales.`,
      { field: "fuelGallons" },
    );
  }
  const [wholePart = "0", fracPart = ""] = str.split(".");
  const paddedFrac = fracPart.padEnd(3, "0");
  const milli = Number.parseInt(wholePart, 10) * 1000 + Number.parseInt(paddedFrac, 10);
  if (!Number.isSafeInteger(milli) || milli < 0) {
    throw new DomainError("INVALID_FLEET_OPERATION", "Cantidad de galones fuera de rango.");
  }
  return milli;
}

export function formatMilliGallons(milli: number): string {
  const sign = milli < 0 ? "-" : "";
  const abs = Math.abs(milli);
  const whole = Math.floor(abs / 1000);
  const frac = Math.round((abs % 1000) / 10); // 2 decimales legibles (ej. 62.50 gal)
  if (frac === 100) {
    return `${sign}${whole + 1}.00`;
  }
  return `${sign}${whole}.${String(frac).padStart(2, "0")}`;
}

export interface FleetUnitInput {
  id: string;
  unitCode: string;
  plateNumber: string;
  unitType: FleetUnitType;
  brand: string;
  model: string;
  year: number;
  assignedDriver?: string | null;
  fuelType: FleetFuelType;
  odometerKm: number;
  maintenanceIntervalKm: number;
  lastMaintenanceKm: number;
  lastMaintenanceDate?: string | null;
  status: FleetUnitStatus;
}

export interface FleetMaintenanceInput {
  id: string;
  fleetUnitId: string;
  maintenanceType: MaintenanceType;
  status: MaintenanceStatus;
  scheduledDate: string;
  completedDate?: string | null;
  odometerKm: number;
  nextDueKm?: number | null;
  nextDueDate?: string | null;
  partsCostCents: Cents;
  laborCostCents: Cents;
  totalCostCents: Cents;
}

export interface FleetTripInput {
  id: string;
  tripCode: string;
  fleetUnitId: string;
  driverName: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string | null;
  status: FleetTripStatus;
  distanceKm: number;
  fuelGallonsMilli: number;
  fuelCostCents: Cents;
  perDiemCents: Cents;
  tollsCents: Cents;
  otherExpensesCents: Cents;
  freightRevenueCents: Cents;
}

export interface FleetExpenseInput {
  id: string;
  fleetUnitId: string;
  expenseDate: string;
  category: FleetExpenseCategory;
  amountCents: Cents;
  fuelGallonsMilli: number;
}

export interface UnitMaintenanceAlert {
  level: MaintenanceAlertLevel;
  nextDueKm: number;
  kmRemaining: number;
  pendingCount: number;
  inProgressCount: number;
  nearestScheduledDate: string | null;
  message: string;
}

/**
 * Evalúa el estado de mantenimiento preventivo de una unidad por kilometraje y agenda.
 */
export function evaluateUnitMaintenanceAlert(
  unit: FleetUnitInput,
  maintenances: ReadonlyArray<FleetMaintenanceInput>,
  asOfDateIso: string,
): UnitMaintenanceAlert {
  const interval = Math.max(1_000, unit.maintenanceIntervalKm);
  const nextDueKm = unit.lastMaintenanceKm + interval;
  const kmRemaining = nextDueKm - unit.odometerKm;

  const activeItems = maintenances.filter(
    (m) => m.fleetUnitId === unit.id && (m.status === "PROGRAMADO" || m.status === "EN_PROCESO"),
  );
  const pendingCount = activeItems.filter((m) => m.status === "PROGRAMADO").length;
  const inProgressCount = activeItems.filter((m) => m.status === "EN_PROCESO").length;

  const scheduledDates = activeItems
    .filter((m) => m.status === "PROGRAMADO")
    .map((m) => m.scheduledDate)
    .sort();
  const nearestScheduledDate = scheduledDates[0] ?? null;

  let daysUntilScheduled: number | null = null;
  if (nearestScheduledDate) {
    daysUntilScheduled = diffCalendarDays(asOfDateIso, nearestScheduledDate);
  }

  let level: MaintenanceAlertLevel = "AL_DIA";
  let message = `Próximo servicio en ${kmRemaining.toLocaleString("es-HN")} km`;

  if (kmRemaining <= 0) {
    level = "VENCIDO";
    message = `Mantenimiento vencido por ${Math.abs(kmRemaining).toLocaleString("es-HN")} km`;
  } else if (daysUntilScheduled !== null && daysUntilScheduled < 0) {
    level = "VENCIDO";
    message = `Orden programada vencida hace ${Math.abs(daysUntilScheduled)} día(s)`;
  } else if (
    kmRemaining <= MAINTENANCE_WARNING_KM ||
    (daysUntilScheduled !== null && daysUntilScheduled <= MAINTENANCE_WARNING_DAYS)
  ) {
    level = "PROXIMO";
    message =
      kmRemaining <= MAINTENANCE_WARNING_KM
        ? `Próximo servicio en ${kmRemaining.toLocaleString("es-HN")} km`
        : `Orden programada en ${daysUntilScheduled} día(s)`;
  }

  return {
    level,
    nextDueKm,
    kmRemaining,
    pendingCount,
    inProgressCount,
    nearestScheduledDate,
    message,
  };
}

export interface UnitPerformanceMetrics {
  unitId: string;
  unitCode: string;
  plateNumber: string;
  unitType: FleetUnitType;
  brandModel: string;
  status: FleetUnitStatus;
  odometerKm: number;
  tripCount: number;
  totalDistanceKm: number;
  totalFuelGallonsMilli: number;
  /** Rendimiento de combustible km/gal (2 decimales exactos, null si no aplica o sin consumo). */
  kmPerGallon: number | null;
  maintenanceCostCents: Cents;
  fuelCostCents: Cents;
  perDiemCostCents: Cents;
  tollsCostCents: Cents;
  otherOperatingCostCents: Cents;
  /** Suma de todos los costos operativos de ruta (sin mantenimiento). */
  operatingCostCents: Cents;
  /** Suma total de operación + mantenimiento. */
  totalCostCents: Cents;
  /** Costo total por kilómetro recorrido (centavos/km, null si 0 km). */
  costPerKmCents: Cents | null;
  /** Costo de mantenimiento por kilómetro recorrido (centavos/km, null si 0 km). */
  maintenanceCostPerKmCents: Cents | null;
  /** Costo de combustible por kilómetro recorrido (centavos/km, null si 0 km). */
  fuelCostPerKmCents: Cents | null;
  totalRevenueCents: Cents;
  netMarginCents: Cents;
  marginPercent: number | null;
  maintenanceAlert: UnitMaintenanceAlert;
}

/**
 * Calcula los costos operativos, viáticos, mantenimientos, rendimiento km/galón,
 * costo por kilómetro y rentabilidad neta de una unidad de transporte.
 */
export function evaluateUnitPerformance(
  unit: FleetUnitInput,
  maintenances: ReadonlyArray<FleetMaintenanceInput>,
  trips: ReadonlyArray<FleetTripInput>,
  expenses: ReadonlyArray<FleetExpenseInput>,
  asOfDateIso: string,
): UnitPerformanceMetrics {
  const unitMaint = maintenances.filter(
    (m) => m.fleetUnitId === unit.id && m.status !== "CANCELADO",
  );
  const unitTrips = trips.filter((t) => t.fleetUnitId === unit.id && t.status !== "CANCELADO");
  const unitExpenses = expenses.filter((e) => e.fleetUnitId === unit.id);

  let maintenanceCostCents = 0;
  for (const m of unitMaint) {
    maintenanceCostCents = addMoney(maintenanceCostCents, m.totalCostCents);
  }

  let totalDistanceKm = 0;
  let totalFuelGallonsMilli = 0;
  let fuelCostCents = 0;
  let perDiemCostCents = 0;
  let tollsCostCents = 0;
  let otherOperatingCostCents = 0;
  let totalRevenueCents = 0;

  for (const t of unitTrips) {
    totalDistanceKm += t.distanceKm;
    totalFuelGallonsMilli += t.fuelGallonsMilli;
    fuelCostCents = addMoney(fuelCostCents, t.fuelCostCents);
    perDiemCostCents = addMoney(perDiemCostCents, t.perDiemCents);
    tollsCostCents = addMoney(tollsCostCents, t.tollsCents);
    otherOperatingCostCents = addMoney(otherOperatingCostCents, t.otherExpensesCents);
    totalRevenueCents = addMoney(totalRevenueCents, t.freightRevenueCents);
  }

  for (const e of unitExpenses) {
    totalFuelGallonsMilli += e.fuelGallonsMilli;
    if (e.category === "COMBUSTIBLE") {
      fuelCostCents = addMoney(fuelCostCents, e.amountCents);
    } else if (e.category === "VIATICOS") {
      perDiemCostCents = addMoney(perDiemCostCents, e.amountCents);
    } else if (e.category === "PEAJES") {
      tollsCostCents = addMoney(tollsCostCents, e.amountCents);
    } else {
      otherOperatingCostCents = addMoney(otherOperatingCostCents, e.amountCents);
    }
  }

  const operatingCostCents = addMoney(
    addMoney(fuelCostCents, perDiemCostCents),
    addMoney(tollsCostCents, otherOperatingCostCents),
  );
  const totalCostCents = addMoney(operatingCostCents, maintenanceCostCents);

  // Rendimiento km/gal = (km * 1000 / galMilli) con 2 decimales -> roundDivHalfUp(km * 100_000, galMilli) / 100
  const kmPerGallon =
    unit.fuelType !== "NO_APLICA" && totalDistanceKm > 0 && totalFuelGallonsMilli > 0
      ? Number(roundDivHalfUp(BigInt(totalDistanceKm) * 100_000n, BigInt(totalFuelGallonsMilli))) /
        100
      : null;

  const costPerKmCents =
    totalDistanceKm > 0
      ? bigIntToSafeCents(roundDivHalfUp(BigInt(totalCostCents), BigInt(totalDistanceKm)))
      : null;

  const maintenanceCostPerKmCents =
    totalDistanceKm > 0
      ? bigIntToSafeCents(roundDivHalfUp(BigInt(maintenanceCostCents), BigInt(totalDistanceKm)))
      : null;

  const fuelCostPerKmCents =
    totalDistanceKm > 0
      ? bigIntToSafeCents(roundDivHalfUp(BigInt(fuelCostCents), BigInt(totalDistanceKm)))
      : null;

  const netMarginCents = subtractMoney(totalRevenueCents, totalCostCents);
  const marginPercent =
    totalRevenueCents > 0
      ? Number(roundDivHalfUp(BigInt(netMarginCents) * 1000n, BigInt(totalRevenueCents))) / 10
      : null;

  const maintenanceAlert = evaluateUnitMaintenanceAlert(unit, maintenances, asOfDateIso);

  return {
    unitId: unit.id,
    unitCode: unit.unitCode,
    plateNumber: unit.plateNumber,
    unitType: unit.unitType,
    brandModel: `${unit.brand} ${unit.model} (${unit.year})`,
    status: unit.status,
    odometerKm: unit.odometerKm,
    tripCount: unitTrips.length,
    totalDistanceKm,
    totalFuelGallonsMilli,
    kmPerGallon,
    maintenanceCostCents,
    fuelCostCents,
    perDiemCostCents,
    tollsCostCents,
    otherOperatingCostCents,
    operatingCostCents,
    totalCostCents,
    costPerKmCents,
    maintenanceCostPerKmCents,
    fuelCostPerKmCents,
    totalRevenueCents,
    netMarginCents,
    marginPercent,
    maintenanceAlert,
  };
}

export interface FleetOverviewSummary {
  totalUnits: number;
  activeUnits: number;
  inMaintenanceUnits: number;
  overdueMaintenanceUnits: number;
  totalDistanceKm: number;
  totalFuelGallonsMilli: number;
  averageKmPerGallon: number | null;
  totalMaintenanceCostCents: Cents;
  totalFuelCostCents: Cents;
  totalPerDiemCostCents: Cents;
  totalTollsAndOtherCents: Cents;
  totalOperatingAndMaintenanceCents: Cents;
  averageCostPerKmCents: Cents | null;
  totalRevenueCents: Cents;
  totalNetMarginCents: Cents;
}

export function summarizeFleetPerformance(
  unitMetrics: ReadonlyArray<UnitPerformanceMetrics>,
): FleetOverviewSummary {
  let activeUnits = 0;
  let inMaintenanceUnits = 0;
  let overdueMaintenanceUnits = 0;
  let totalDistanceKm = 0;
  let motorizedDistanceKm = 0;
  let totalFuelGallonsMilli = 0;
  let totalMaintenanceCostCents = 0;
  let totalFuelCostCents = 0;
  let totalPerDiemCostCents = 0;
  let totalTollsAndOtherCents = 0;
  let totalOperatingAndMaintenanceCents = 0;
  let totalRevenueCents = 0;

  for (const m of unitMetrics) {
    if (m.status === "ACTIVA") activeUnits += 1;
    if (m.status === "EN_MANTENIMIENTO") inMaintenanceUnits += 1;
    if (m.maintenanceAlert.level === "VENCIDO") overdueMaintenanceUnits += 1;

    totalDistanceKm += m.totalDistanceKm;
    if (m.kmPerGallon !== null) {
      motorizedDistanceKm += m.totalDistanceKm;
    }
    totalFuelGallonsMilli += m.totalFuelGallonsMilli;
    totalMaintenanceCostCents = addMoney(totalMaintenanceCostCents, m.maintenanceCostCents);
    totalFuelCostCents = addMoney(totalFuelCostCents, m.fuelCostCents);
    totalPerDiemCostCents = addMoney(totalPerDiemCostCents, m.perDiemCostCents);
    totalTollsAndOtherCents = addMoney(
      totalTollsAndOtherCents,
      addMoney(m.tollsCostCents, m.otherOperatingCostCents),
    );
    totalOperatingAndMaintenanceCents = addMoney(totalOperatingAndMaintenanceCents, m.totalCostCents);
    totalRevenueCents = addMoney(totalRevenueCents, m.totalRevenueCents);
  }

  const averageKmPerGallon =
    motorizedDistanceKm > 0 && totalFuelGallonsMilli > 0
      ? Number(
          roundDivHalfUp(BigInt(motorizedDistanceKm) * 100_000n, BigInt(totalFuelGallonsMilli)),
        ) / 100
      : null;

  const averageCostPerKmCents =
    totalDistanceKm > 0
      ? bigIntToSafeCents(
          roundDivHalfUp(BigInt(totalOperatingAndMaintenanceCents), BigInt(totalDistanceKm)),
        )
      : null;

  return {
    totalUnits: unitMetrics.length,
    activeUnits,
    inMaintenanceUnits,
    overdueMaintenanceUnits,
    totalDistanceKm,
    totalFuelGallonsMilli,
    averageKmPerGallon,
    totalMaintenanceCostCents,
    totalFuelCostCents,
    totalPerDiemCostCents,
    totalTollsAndOtherCents,
    totalOperatingAndMaintenanceCents,
    averageCostPerKmCents,
    totalRevenueCents,
    totalNetMarginCents: subtractMoney(totalRevenueCents, totalOperatingAndMaintenanceCents),
  };
}

export function exportFleetPerformanceCsv(input: {
  asOfDateIso: string;
  unitMetrics: ReadonlyArray<UnitPerformanceMetrics>;
}): string {
  const headers = [
    "Fecha Corte",
    "Código Unidad",
    "Placa",
    "Tipo",
    "Marca / Modelo",
    "Estado",
    "Odómetro (km)",
    "Viajes",
    "Km Recorridos",
    "Combustible (gal)",
    "Rendimiento (km/gal)",
    "Mantenimientos (L)",
    "Combustible (L)",
    "Viáticos (L)",
    "Peajes y Otros (L)",
    "Costo Total (L)",
    "Costo/km (L)",
    "Ingresos Fletes (L)",
    "Margen Neto (L)",
    "Alerta Preventiva",
  ];

  const dateFormatted = formatHondurasDate(input.asOfDateIso);
  const rows = input.unitMetrics.map((m) => [
    dateFormatted,
    m.unitCode,
    m.plateNumber,
    FLEET_UNIT_TYPE_LABELS[m.unitType],
    m.brandModel,
    FLEET_UNIT_STATUS_LABELS[m.status],
    String(m.odometerKm),
    String(m.tripCount),
    String(m.totalDistanceKm),
    formatMilliGallons(m.totalFuelGallonsMilli),
    m.kmPerGallon !== null ? m.kmPerGallon.toFixed(2) : "N/A",
    formatPlainDecimal(m.maintenanceCostCents),
    formatPlainDecimal(m.fuelCostCents),
    formatPlainDecimal(m.perDiemCostCents),
    formatPlainDecimal(addMoney(m.tollsCostCents, m.otherOperatingCostCents)),
    formatPlainDecimal(m.totalCostCents),
    m.costPerKmCents !== null ? formatPlainDecimal(m.costPerKmCents) : "N/A",
    formatPlainDecimal(m.totalRevenueCents),
    formatPlainDecimal(m.netMarginCents),
    m.maintenanceAlert.level,
  ]);

  return buildCsvDocument(headers, rows);
}
