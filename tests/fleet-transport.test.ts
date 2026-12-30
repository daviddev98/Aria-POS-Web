import { describe, expect, it } from "vitest";
import {
  evaluateUnitMaintenanceAlert,
  evaluateUnitPerformance,
  exportFleetPerformanceCsv,
  FleetExpenseInput,
  FleetMaintenanceInput,
  FleetTripInput,
  FleetUnitInput,
  formatMilliGallons,
  formatTripCode,
  parseGallonsToMilli,
  summarizeFleetPerformance,
} from "@/domain/fleet/transport";
import { UTF8_BOM } from "@/domain/sar/exports";

const UNIT_CABEZAL: FleetUnitInput = {
  id: "u-1",
  unitCode: "CAB-001",
  plateNumber: "AAN-4512",
  unitType: "CABEZAL",
  brand: "Freightliner",
  model: "Cascadia",
  year: 2022,
  assignedDriver: "José Mejía",
  fuelType: "DIESEL",
  odometerKm: 129_200,
  maintenanceIntervalKm: 10_000,
  lastMaintenanceKm: 120_000,
  lastMaintenanceDate: "2026-11-10",
  status: "ACTIVA",
};

const UNIT_TRAILER: FleetUnitInput = {
  id: "u-2",
  unitCode: "TRL-001",
  plateNumber: "RAE-8821",
  unitType: "TRAILER",
  brand: "Utility",
  model: "Furgón Seco 53'",
  year: 2021,
  assignedDriver: "José Mejía",
  fuelType: "NO_APLICA",
  odometerKm: 92_500,
  maintenanceIntervalKm: 15_000,
  lastMaintenanceKm: 75_000, // Vencido por 2,500 km
  lastMaintenanceDate: "2026-08-01",
  status: "EN_MANTENIMIENTO",
};

const SAMPLE_MAINTS: FleetMaintenanceInput[] = [
  {
    id: "m-1",
    fleetUnitId: "u-1",
    maintenanceType: "PREVENTIVO",
    status: "COMPLETADO",
    scheduledDate: "2026-12-05",
    completedDate: "2026-12-05",
    odometerKm: 120_000,
    partsCostCents: 650_000,
    laborCostCents: 250_000,
    totalCostCents: 900_000, // L 9,000.00
  },
  {
    id: "m-2",
    fleetUnitId: "u-1",
    maintenanceType: "LLANTAS",
    status: "CANCELADO",
    scheduledDate: "2026-12-10",
    odometerKm: 125_000,
    partsCostCents: 999_999,
    laborCostCents: 0,
    totalCostCents: 999_999,
  },
  {
    id: "m-3",
    fleetUnitId: "u-2",
    maintenanceType: "CORRECTIVO",
    status: "EN_PROCESO",
    scheduledDate: "2026-12-28",
    odometerKm: 92_500,
    partsCostCents: 800_000,
    laborCostCents: 400_000,
    totalCostCents: 1_200_000, // L 12,000.00
  },
];

const SAMPLE_TRIPS: FleetTripInput[] = [
  {
    id: "t-1",
    tripCode: "VJ-2026-0001",
    fleetUnitId: "u-1",
    driverName: "José Mejía",
    origin: "Puerto Cortés",
    destination: "Tegucigalpa",
    departureDate: "2026-12-12",
    returnDate: "2026-12-13",
    status: "COMPLETADO",
    distanceKm: 600,
    fuelGallonsMilli: 60_000, // 60.000 gal -> 10.00 km/gal exacto
    fuelCostCents: 600_000, // L 6,000.00
    perDiemCents: 150_000, // L 1,500.00 viáticos
    tollsCents: 90_000, // L 900.00 peajes
    otherExpensesCents: 60_000, // L 600.00 otros
    freightRevenueCents: 3_000_000, // L 30,000.00 flete
  },
  {
    id: "t-2",
    tripCode: "VJ-2026-0002",
    fleetUnitId: "u-1",
    driverName: "José Mejía",
    origin: "Tegucigalpa",
    destination: "San Pedro Sula",
    departureDate: "2026-12-20",
    returnDate: "2026-12-21",
    status: "COMPLETADO",
    distanceKm: 400,
    fuelGallonsMilli: 40_000, // 40.000 gal -> total 1000 km / 100 gal = 10.00 km/gal
    fuelCostCents: 400_000, // L 4,000.00
    perDiemCents: 100_000, // L 1,000.00
    tollsCents: 50_000, // L 500.00
    otherExpensesCents: 0,
    freightRevenueCents: 2_000_000, // L 20,000.00
  },
];

const SAMPLE_EXPENSES: FleetExpenseInput[] = [
  {
    id: "e-1",
    fleetUnitId: "u-1",
    expenseDate: "2026-12-22",
    category: "VIATICOS",
    amountCents: 50_000, // L 500.00 viático adicional
    fuelGallonsMilli: 0,
  },
  {
    id: "e-2",
    fleetUnitId: "u-1",
    expenseDate: "2026-12-23",
    category: "SEGURO_PERMISOS",
    amountCents: 200_000, // L 2,000.00 permiso IHTT
    fuelGallonsMilli: 0,
  },
];

describe("fleet-transport (mantenimientos, viáticos, costos operativos y rendimiento km/gal)", () => {
  it("parsea y formatea galones en milésimas enteras y códigos de viaje", () => {
    expect(parseGallonsToMilli("62.5")).toBe(62_500);
    expect(parseGallonsToMilli(0)).toBe(0);
    expect(parseGallonsToMilli("")).toBe(0);
    expect(formatMilliGallons(62_500)).toBe("62.50");
    expect(formatMilliGallons(10_999)).toBe("11.00");
    expect(formatTripCode(2026, 9)).toBe("VJ-2026-0009");
    expect(() => parseGallonsToMilli("-5")).toThrow();
    expect(() => parseGallonsToMilli("12.3456")).toThrow();
  });

  it("calcula rendimiento km/galón, costo/km, viáticos, mantenimiento y margen neto por unidad", () => {
    const perf1 = evaluateUnitPerformance(
      UNIT_CABEZAL,
      SAMPLE_MAINTS,
      SAMPLE_TRIPS,
      SAMPLE_EXPENSES,
      "2026-12-30",
    );

    // 1,000 km / 100.00 gal = 10.00 km/gal
    expect(perf1.totalDistanceKm).toBe(1_000);
    expect(perf1.totalFuelGallonsMilli).toBe(100_000);
    expect(perf1.kmPerGallon).toBe(10);

    // Costos CAB-001 (cancelado m-2 excluido):
    // Mantenimiento: 900,000
    // Combustible: 600,000 + 400,000 = 1,000,000
    // Viáticos: 150,000 + 100,000 + 50,000 = 300,000
    // Peajes: 90,000 + 50,000 = 140,000
    // Otros + IHTT: 60,000 + 200,000 = 260,000
    // Total operativo: 1,700,000 | Total general: 2,600,000 -> L 26.00/km
    expect(perf1.maintenanceCostCents).toBe(900_000);
    expect(perf1.fuelCostCents).toBe(1_000_000);
    expect(perf1.perDiemCostCents).toBe(300_000);
    expect(perf1.tollsCostCents).toBe(140_000);
    expect(perf1.otherOperatingCostCents).toBe(260_000);
    expect(perf1.operatingCostCents).toBe(1_700_000);
    expect(perf1.totalCostCents).toBe(2_600_000);
    expect(perf1.costPerKmCents).toBe(2_600);
    expect(perf1.maintenanceCostPerKmCents).toBe(900);
    expect(perf1.fuelCostPerKmCents).toBe(1_000);

    // Ingresos 5,000,000 - Costos 2,600,000 = 2,400,000 (48.0%)
    expect(perf1.totalRevenueCents).toBe(5_000_000);
    expect(perf1.netMarginCents).toBe(2_400_000);
    expect(perf1.marginPercent).toBe(48);
    // 130,000 - 129,200 = 800 km restantes <= 1,500 km -> PROXIMO
    expect(perf1.maintenanceAlert.level).toBe("PROXIMO");
    expect(perf1.maintenanceAlert.kmRemaining).toBe(800);

    const perf2 = evaluateUnitPerformance(
      UNIT_TRAILER,
      SAMPLE_MAINTS,
      SAMPLE_TRIPS,
      SAMPLE_EXPENSES,
      "2026-12-30",
    );
    expect(perf2.kmPerGallon).toBeNull();
    expect(perf2.costPerKmCents).toBeNull();
    expect(perf2.maintenanceAlert.level).toBe("VENCIDO");
    expect(perf2.maintenanceAlert.inProgressCount).toBe(1);

    // Resumen consolidado y CSV
    const summary = summarizeFleetPerformance([perf1, perf2]);
    expect(summary.totalUnits).toBe(2);
    expect(summary.activeUnits).toBe(1);
    expect(summary.inMaintenanceUnits).toBe(1);
    expect(summary.overdueMaintenanceUnits).toBe(1);
    expect(summary.averageKmPerGallon).toBe(10);
    expect(summary.totalMaintenanceCostCents).toBe(2_100_000);
    expect(summary.totalOperatingAndMaintenanceCents).toBe(3_800_000);

    const csv = exportFleetPerformanceCsv({
      asOfDateIso: "2026-12-30",
      unitMetrics: [perf1, perf2],
    });
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain("CAB-001");
    expect(csv).toContain("AAN-4512");
    expect(csv).toContain("10.00");
  });

  it("detecta orden programada vencida o próxima por fecha aunque el odómetro esté al día", () => {
    const freshUnit: FleetUnitInput = { ...UNIT_CABEZAL, odometerKm: 121_000 };
    const overdueOrder = evaluateUnitMaintenanceAlert(
      freshUnit,
      [
        {
          id: "m-late",
          fleetUnitId: freshUnit.id,
          maintenanceType: "INSPECCION",
          status: "PROGRAMADO",
          scheduledDate: "2026-12-20",
          odometerKm: 121_000,
          partsCostCents: 0,
          laborCostCents: 50_000,
          totalCostCents: 50_000,
        },
      ],
      "2026-12-30",
    );
    expect(overdueOrder.level).toBe("VENCIDO");

    const upcomingOrder = evaluateUnitMaintenanceAlert(
      freshUnit,
      [
        {
          id: "m-soon",
          fleetUnitId: freshUnit.id,
          maintenanceType: "INSPECCION",
          status: "PROGRAMADO",
          scheduledDate: "2027-01-05",
          odometerKm: 121_000,
          partsCostCents: 0,
          laborCostCents: 50_000,
          totalCostCents: 50_000,
        },
      ],
      "2026-12-30",
    );
    expect(upcomingOrder.level).toBe("PROXIMO");
  });
});
