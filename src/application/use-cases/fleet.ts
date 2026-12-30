import { z } from "zod";
import { Clock, SystemClock } from "@/application/ports/clock";
import {
  createFleetMaintenanceSchema,
  createFleetTripSchema,
  createFleetUnitSchema,
  recordFleetExpenseSchema,
  updateFleetMaintenanceStatusSchema,
  updateFleetUnitStatusSchema,
} from "@/application/dto/schemas";
import {
  evaluateUnitPerformance,
  exportFleetPerformanceCsv,
  FleetExpenseCategory,
  FleetFuelType,
  FleetTripStatus,
  FleetUnitStatus,
  FleetUnitType,
  formatTripCode,
  MaintenanceStatus,
  MaintenanceType,
} from "@/domain/fleet/transport";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { DomainError } from "@/domain/sar/errors";
import { addMoney } from "@/domain/sar/money";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";

export async function createFleetUnitUseCase(
  rawInput: z.infer<typeof createFleetUnitSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createFleetUnitSchema.parse(rawInput);
  const normalizedCode = input.unitCode.toUpperCase();
  const normalizedPlate = input.plateNumber.toUpperCase();

  return prisma.$transaction(async (tx) => {
    const existingCode = await tx.fleetUnit.findUnique({ where: { unitCode: normalizedCode } });
    if (existingCode) {
      throw new DomainError(
        "FLEET_UNIT_CODE_EXISTS",
        `Ya existe una unidad con el código "${normalizedCode}".`,
        { field: "unitCode" },
      );
    }
    const existingPlate = await tx.fleetUnit.findUnique({
      where: { plateNumber: normalizedPlate },
    });
    if (existingPlate) {
      throw new DomainError(
        "FLEET_UNIT_CODE_EXISTS",
        `Ya existe una unidad registrada con la placa "${normalizedPlate}".`,
        { field: "plateNumber" },
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const created = await tx.fleetUnit.create({
      data: {
        unitCode: normalizedCode,
        plateNumber: normalizedPlate,
        unitType: input.unitType,
        brand: input.brand,
        model: input.model,
        year: input.year,
        vin: input.vin || null,
        assignedDriver: input.assignedDriver || null,
        fuelType: input.unitType === "TRAILER" ? "NO_APLICA" : input.fuelType,
        odometerKm: input.odometerKm,
        maintenanceIntervalKm: input.maintenanceIntervalKm,
        lastMaintenanceKm:
          input.lastMaintenanceKm > 0 ? input.lastMaintenanceKm : input.odometerKm,
        lastMaintenanceDate: input.lastMaintenanceDate || null,
        status: "ACTIVA",
        notes: input.notes || null,
        userId: input.userId,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "FLEET_UNIT_CREATED",
      entityType: "FleetUnit",
      entityId: created.id,
      payload: {
        unitCode: created.unitCode,
        plateNumber: created.plateNumber,
        unitType: created.unitType,
        odometerKm: created.odometerKm,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function updateFleetUnitStatusUseCase(
  rawInput: z.infer<typeof updateFleetUnitStatusSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = updateFleetUnitStatusSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const unit = await tx.fleetUnit.findUnique({ where: { id: input.fleetUnitId } });
    if (!unit) {
      throw new DomainError("FLEET_UNIT_NOT_FOUND", "Unidad de transporte no encontrada.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const updated = await tx.fleetUnit.update({
      where: { id: unit.id },
      data: {
        status: input.status,
        ...(input.odometerKm !== undefined ? { odometerKm: input.odometerKm } : {}),
        ...(input.assignedDriver !== undefined ? { assignedDriver: input.assignedDriver } : {}),
      },
    });

    await appendAuditEntry(tx, {
      eventType: "FLEET_UNIT_UPDATED",
      entityType: "FleetUnit",
      entityId: updated.id,
      payload: {
        unitCode: updated.unitCode,
        status: updated.status,
        odometerKm: updated.odometerKm,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function createFleetMaintenanceUseCase(
  rawInput: z.infer<typeof createFleetMaintenanceSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createFleetMaintenanceSchema.parse(rawInput);
  const totalCostCents = addMoney(input.partsCostCents, input.laborCostCents);

  return prisma.$transaction(async (tx) => {
    const unit = await tx.fleetUnit.findUnique({ where: { id: input.fleetUnitId } });
    if (!unit) {
      throw new DomainError("FLEET_UNIT_NOT_FOUND", "Unidad de transporte no encontrada.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();
    const todayIso = formatIsoCalendarDate(now);
    const completedDate =
      input.status === "COMPLETADO" ? (input.completedDate ?? todayIso) : null;
    const nextDueKm =
      input.maintenanceType === "PREVENTIVO"
        ? input.odometerKm + unit.maintenanceIntervalKm
        : null;

    const created = await tx.fleetMaintenance.create({
      data: {
        fleetUnitId: unit.id,
        maintenanceType: input.maintenanceType,
        status: input.status,
        scheduledDate: input.scheduledDate,
        completedDate,
        odometerKm: input.odometerKm,
        nextDueKm,
        workshopName: input.workshopName || null,
        invoiceReference: input.invoiceReference || null,
        partsCostCents: input.partsCostCents,
        laborCostCents: input.laborCostCents,
        totalCostCents,
        description: input.description,
        notes: input.notes || null,
        userId: input.userId,
        createdAt: now,
      },
    });

    // Actualizar estado y odómetro de la unidad según el mantenimiento
    const unitPatch: {
      status?: string;
      odometerKm?: number;
      lastMaintenanceKm?: number;
      lastMaintenanceDate?: string;
    } = {};

    if (input.odometerKm > unit.odometerKm) {
      unitPatch.odometerKm = input.odometerKm;
    }
    if (input.status === "EN_PROCESO") {
      unitPatch.status = "EN_MANTENIMIENTO";
    } else if (input.status === "COMPLETADO" && input.maintenanceType === "PREVENTIVO") {
      unitPatch.lastMaintenanceKm = Math.max(unit.lastMaintenanceKm, input.odometerKm);
      unitPatch.lastMaintenanceDate = completedDate ?? input.scheduledDate;
    }

    if (Object.keys(unitPatch).length > 0) {
      await tx.fleetUnit.update({ where: { id: unit.id }, data: unitPatch });
    }

    await appendAuditEntry(tx, {
      eventType: "FLEET_MAINTENANCE_CREATED",
      entityType: "FleetMaintenance",
      entityId: created.id,
      payload: {
        unitCode: unit.unitCode,
        maintenanceType: created.maintenanceType,
        status: created.status,
        totalCostCents: created.totalCostCents,
        odometerKm: created.odometerKm,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function updateFleetMaintenanceStatusUseCase(
  rawInput: z.infer<typeof updateFleetMaintenanceStatusSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = updateFleetMaintenanceStatusSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const maint = await tx.fleetMaintenance.findUnique({
      where: { id: input.maintenanceId },
      include: { fleetUnit: true },
    });
    if (!maint) {
      throw new DomainError("FLEET_MAINTENANCE_NOT_FOUND", "Orden de mantenimiento no encontrada.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();
    const todayIso = formatIsoCalendarDate(now);

    const nextParts = input.partsCostCents ?? maint.partsCostCents;
    const nextLabor = input.laborCostCents ?? maint.laborCostCents;
    const nextTotal = addMoney(nextParts, nextLabor);
    const nextOdo = input.odometerKm ?? maint.odometerKm;
    const completedDate =
      input.status === "COMPLETADO" ? (input.completedDate ?? todayIso) : maint.completedDate;

    const updated = await tx.fleetMaintenance.update({
      where: { id: maint.id },
      data: {
        status: input.status,
        completedDate,
        odometerKm: nextOdo,
        partsCostCents: nextParts,
        laborCostCents: nextLabor,
        totalCostCents: nextTotal,
        ...(input.invoiceReference !== undefined ? { invoiceReference: input.invoiceReference } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.status === "COMPLETADO" && maint.maintenanceType === "PREVENTIVO"
          ? { nextDueKm: nextOdo + maint.fleetUnit.maintenanceIntervalKm }
          : {}),
      },
    });

    // Sincronizar estado de la unidad
    const otherInProgress = await tx.fleetMaintenance.count({
      where: {
        fleetUnitId: maint.fleetUnitId,
        id: { not: maint.id },
        status: "EN_PROCESO",
      },
    });

    const unitPatch: {
      status?: string;
      odometerKm?: number;
      lastMaintenanceKm?: number;
      lastMaintenanceDate?: string;
    } = {};

    if (nextOdo > maint.fleetUnit.odometerKm) {
      unitPatch.odometerKm = nextOdo;
    }
    if (input.status === "EN_PROCESO") {
      unitPatch.status = "EN_MANTENIMIENTO";
    } else if (
      (input.status === "COMPLETADO" || input.status === "CANCELADO") &&
      otherInProgress === 0 &&
      maint.fleetUnit.status === "EN_MANTENIMIENTO"
    ) {
      unitPatch.status = "ACTIVA";
    }

    if (input.status === "COMPLETADO" && maint.maintenanceType === "PREVENTIVO") {
      unitPatch.lastMaintenanceKm = Math.max(maint.fleetUnit.lastMaintenanceKm, nextOdo);
      unitPatch.lastMaintenanceDate = completedDate ?? todayIso;
    }

    if (Object.keys(unitPatch).length > 0) {
      await tx.fleetUnit.update({ where: { id: maint.fleetUnitId }, data: unitPatch });
    }

    await appendAuditEntry(tx, {
      eventType: "FLEET_MAINTENANCE_STATUS_UPDATED",
      entityType: "FleetMaintenance",
      entityId: updated.id,
      payload: {
        unitCode: maint.fleetUnit.unitCode,
        previousStatus: maint.status,
        newStatus: updated.status,
        totalCostCents: updated.totalCostCents,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function createFleetTripUseCase(
  rawInput: z.infer<typeof createFleetTripSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createFleetTripSchema.parse(rawInput);

  if (input.endOdometerKm < input.startOdometerKm) {
    throw new DomainError(
      "INVALID_FLEET_OPERATION",
      "El odómetro final no puede ser menor que el odómetro inicial.",
      { field: "endOdometerKm" },
    );
  }
  const distanceKm = input.endOdometerKm - input.startOdometerKm;

  return prisma.$transaction(async (tx) => {
    const unit = await tx.fleetUnit.findUnique({ where: { id: input.fleetUnitId } });
    if (!unit) {
      throw new DomainError("FLEET_UNIT_NOT_FOUND", "Unidad de transporte no encontrada.");
    }

    const year = Number.parseInt(input.departureDate.slice(0, 4), 10) || 2026;
    const prefix = `VJ-${year}-`;
    const latest = await tx.fleetTrip.findFirst({
      where: { tripCode: { startsWith: prefix } },
      orderBy: { tripCode: "desc" },
      select: { tripCode: true },
    });
    const lastSeq = latest ? Number.parseInt(latest.tripCode.slice(prefix.length), 10) || 0 : 0;
    const tripCode = formatTripCode(year, lastSeq + 1);

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const created = await tx.fleetTrip.create({
      data: {
        tripCode,
        fleetUnitId: unit.id,
        driverName: input.driverName,
        origin: input.origin,
        destination: input.destination,
        departureDate: input.departureDate,
        returnDate: input.returnDate || null,
        status: input.status,
        startOdometerKm: input.startOdometerKm,
        endOdometerKm: input.endOdometerKm,
        distanceKm,
        cargoDescription: input.cargoDescription || null,
        fuelGallonsMilli: input.fuelGallonsMilli,
        fuelCostCents: input.fuelCostCents,
        perDiemCents: input.perDiemCents,
        tollsCents: input.tollsCents,
        otherExpensesCents: input.otherExpensesCents,
        freightRevenueCents: input.freightRevenueCents,
        notes: input.notes || null,
        userId: input.userId,
        createdAt: now,
      },
    });

    if (input.endOdometerKm > unit.odometerKm) {
      await tx.fleetUnit.update({
        where: { id: unit.id },
        data: { odometerKm: input.endOdometerKm },
      });
    }

    await appendAuditEntry(tx, {
      eventType: "FLEET_TRIP_CREATED",
      entityType: "FleetTrip",
      entityId: created.id,
      payload: {
        tripCode: created.tripCode,
        unitCode: unit.unitCode,
        route: `${created.origin} -> ${created.destination}`,
        distanceKm: created.distanceKm,
        fuelCostCents: created.fuelCostCents,
        perDiemCents: created.perDiemCents,
        freightRevenueCents: created.freightRevenueCents,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function recordFleetExpenseUseCase(
  rawInput: z.infer<typeof recordFleetExpenseSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = recordFleetExpenseSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const unit = await tx.fleetUnit.findUnique({ where: { id: input.fleetUnitId } });
    if (!unit) {
      throw new DomainError("FLEET_UNIT_NOT_FOUND", "Unidad de transporte no encontrada.");
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const created = await tx.fleetExpense.create({
      data: {
        fleetUnitId: unit.id,
        fleetTripId: input.fleetTripId || null,
        expenseDate: input.expenseDate,
        category: input.category,
        driverName: input.driverName || null,
        reference: input.reference || null,
        description: input.description,
        amountCents: input.amountCents,
        fuelGallonsMilli: input.category === "COMBUSTIBLE" ? input.fuelGallonsMilli : 0,
        notes: input.notes || null,
        userId: input.userId,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "FLEET_EXPENSE_RECORDED",
      entityType: "FleetExpense",
      entityId: created.id,
      payload: {
        unitCode: unit.unitCode,
        category: created.category,
        amountCents: created.amountCents,
        reference: created.reference,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function exportFleetPerformanceCsvUseCase(asOfDate: Date = new Date()): Promise<string> {
  const asOfDateIso = formatIsoCalendarDate(asOfDate);
  const [units, maintenances, trips, expenses] = await Promise.all([
    prisma.fleetUnit.findMany({ orderBy: { unitCode: "asc" } }),
    prisma.fleetMaintenance.findMany(),
    prisma.fleetTrip.findMany(),
    prisma.fleetExpense.findMany(),
  ]);

  const mappedMaint = maintenances.map((m) => ({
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

  const mappedTrips = trips.map((t) => ({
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

  const mappedExpenses = expenses.map((e) => ({
    id: e.id,
    fleetUnitId: e.fleetUnitId,
    expenseDate: e.expenseDate,
    category: e.category as FleetExpenseCategory,
    amountCents: e.amountCents,
    fuelGallonsMilli: e.fuelGallonsMilli,
  }));

  const unitMetrics = units.map((u) =>
    evaluateUnitPerformance(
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
      mappedMaint,
      mappedTrips,
      mappedExpenses,
      asOfDateIso,
    ),
  );

  return exportFleetPerformanceCsv({ asOfDateIso, unitMetrics });
}
