import { FleetTransportView } from "@/components/fleet/fleet-transport-view";
import {
  evaluateUnitPerformance,
  FleetExpenseCategory,
  FleetFuelType,
  FleetTripStatus,
  FleetUnitStatus,
  FleetUnitType,
  MaintenanceStatus,
  MaintenanceType,
  summarizeFleetPerformance,
} from "@/domain/fleet/transport";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function TransportFleetPage() {
  const todayIso = formatIsoCalendarDate(new Date());

  const [units, maintenances, trips, expenses] = await Promise.all([
    prisma.fleetUnit.findMany({
      orderBy: [{ status: "asc" }, { unitCode: "asc" }],
    }),
    prisma.fleetMaintenance.findMany({
      include: {
        fleetUnit: { select: { unitCode: true, plateNumber: true } },
        user: { select: { name: true } },
      },
      orderBy: [{ scheduledDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.fleetTrip.findMany({
      include: {
        fleetUnit: { select: { unitCode: true, plateNumber: true } },
        user: { select: { name: true } },
      },
      orderBy: [{ departureDate: "desc" }, { tripCode: "desc" }],
    }),
    prisma.fleetExpense.findMany({
      include: {
        fleetUnit: { select: { unitCode: true, plateNumber: true } },
        fleetTrip: { select: { tripCode: true } },
        user: { select: { name: true } },
      },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  const domainMaints = maintenances.map((m) => ({
    id: m.id,
    fleetUnitId: m.fleetUnitId,
    maintenanceType: m.maintenanceType as MaintenanceType,
    status: m.status as MaintenanceStatus,
    scheduledDate: m.scheduledDate,
    completedDate: m.completedDate,
    odometerKm: m.odometerKm,
    nextDueKm: m.nextDueKm,
    nextDueDate: m.nextDueDate,
    partsCostCents: m.partsCostCents,
    laborCostCents: m.laborCostCents,
    totalCostCents: m.totalCostCents,
  }));

  const domainTrips = trips.map((t) => ({
    id: t.id,
    tripCode: t.tripCode,
    fleetUnitId: t.fleetUnitId,
    driverName: t.driverName,
    origin: t.origin,
    destination: t.destination,
    departureDate: t.departureDate,
    returnDate: t.returnDate,
    status: t.status as FleetTripStatus,
    distanceKm: t.distanceKm,
    fuelGallonsMilli: t.fuelGallonsMilli,
    fuelCostCents: t.fuelCostCents,
    perDiemCents: t.perDiemCents,
    tollsCents: t.tollsCents,
    otherExpensesCents: t.otherExpensesCents,
    freightRevenueCents: t.freightRevenueCents,
  }));

  const domainExpenses = expenses.map((e) => ({
    id: e.id,
    fleetUnitId: e.fleetUnitId,
    expenseDate: e.expenseDate,
    category: e.category as FleetExpenseCategory,
    amountCents: e.amountCents,
    fuelGallonsMilli: e.fuelGallonsMilli,
  }));

  const serializedUnits = units.map((u) => {
    const performance = evaluateUnitPerformance(
      {
        id: u.id,
        unitCode: u.unitCode,
        plateNumber: u.plateNumber,
        unitType: u.unitType as FleetUnitType,
        brand: u.brand,
        model: u.model,
        year: u.year,
        assignedDriver: u.assignedDriver,
        fuelType: u.fuelType as FleetFuelType,
        odometerKm: u.odometerKm,
        maintenanceIntervalKm: u.maintenanceIntervalKm,
        lastMaintenanceKm: u.lastMaintenanceKm,
        lastMaintenanceDate: u.lastMaintenanceDate,
        status: u.status as FleetUnitStatus,
      },
      domainMaints,
      domainTrips,
      domainExpenses,
      todayIso,
    );

    return {
      id: u.id,
      unitCode: u.unitCode,
      plateNumber: u.plateNumber,
      unitType: u.unitType as FleetUnitType,
      brand: u.brand,
      model: u.model,
      year: u.year,
      vin: u.vin,
      assignedDriver: u.assignedDriver,
      fuelType: u.fuelType as FleetFuelType,
      odometerKm: u.odometerKm,
      maintenanceIntervalKm: u.maintenanceIntervalKm,
      lastMaintenanceKm: u.lastMaintenanceKm,
      lastMaintenanceDate: u.lastMaintenanceDate,
      status: u.status as FleetUnitStatus,
      notes: u.notes,
      performance,
    };
  });

  const overview = summarizeFleetPerformance(serializedUnits.map((u) => u.performance));

  return (
    <FleetTransportView
      defaultDateIso={todayIso}
      units={serializedUnits}
      overview={overview}
      maintenances={maintenances.map((m) => ({
        id: m.id,
        fleetUnitId: m.fleetUnitId,
        unitCode: m.fleetUnit.unitCode,
        plateNumber: m.fleetUnit.plateNumber,
        maintenanceType: m.maintenanceType as MaintenanceType,
        status: m.status as MaintenanceStatus,
        scheduledDate: m.scheduledDate,
        completedDate: m.completedDate,
        odometerKm: m.odometerKm,
        nextDueKm: m.nextDueKm,
        workshopName: m.workshopName,
        invoiceReference: m.invoiceReference,
        partsCostCents: m.partsCostCents,
        laborCostCents: m.laborCostCents,
        totalCostCents: m.totalCostCents,
        description: m.description,
        notes: m.notes,
        userName: m.user.name,
      }))}
      trips={trips.map((t) => ({
        id: t.id,
        tripCode: t.tripCode,
        fleetUnitId: t.fleetUnitId,
        unitCode: t.fleetUnit.unitCode,
        plateNumber: t.fleetUnit.plateNumber,
        driverName: t.driverName,
        origin: t.origin,
        destination: t.destination,
        departureDate: t.departureDate,
        returnDate: t.returnDate,
        status: t.status as FleetTripStatus,
        startOdometerKm: t.startOdometerKm,
        endOdometerKm: t.endOdometerKm,
        distanceKm: t.distanceKm,
        cargoDescription: t.cargoDescription,
        fuelGallonsMilli: t.fuelGallonsMilli,
        fuelCostCents: t.fuelCostCents,
        perDiemCents: t.perDiemCents,
        tollsCents: t.tollsCents,
        otherExpensesCents: t.otherExpensesCents,
        freightRevenueCents: t.freightRevenueCents,
        notes: t.notes,
        userName: t.user.name,
      }))}
      expenses={expenses.map((e) => ({
        id: e.id,
        fleetUnitId: e.fleetUnitId,
        unitCode: e.fleetUnit.unitCode,
        plateNumber: e.fleetUnit.plateNumber,
        tripCode: e.fleetTrip?.tripCode ?? null,
        expenseDate: e.expenseDate,
        category: e.category as FleetExpenseCategory,
        driverName: e.driverName,
        reference: e.reference,
        description: e.description,
        amountCents: e.amountCents,
        fuelGallonsMilli: e.fuelGallonsMilli,
        notes: e.notes,
        userName: e.user.name,
      }))}
    />
  );
}
