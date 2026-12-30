-- CreateTable
CREATE TABLE "FleetUnit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "unitCode" TEXT NOT NULL,
    "plateNumber" TEXT NOT NULL,
    "unitType" TEXT NOT NULL DEFAULT 'CABEZAL',
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "vin" TEXT,
    "assignedDriver" TEXT,
    "fuelType" TEXT NOT NULL DEFAULT 'DIESEL',
    "odometerKm" INTEGER NOT NULL DEFAULT 0,
    "maintenanceIntervalKm" INTEGER NOT NULL DEFAULT 10000,
    "lastMaintenanceKm" INTEGER NOT NULL DEFAULT 0,
    "lastMaintenanceDate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVA',
    "fixedAssetId" TEXT,
    "notes" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FleetUnit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FleetMaintenance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fleetUnitId" TEXT NOT NULL,
    "maintenanceType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROGRAMADO',
    "scheduledDate" TEXT NOT NULL,
    "completedDate" TEXT,
    "odometerKm" INTEGER NOT NULL,
    "nextDueKm" INTEGER,
    "nextDueDate" TEXT,
    "workshopName" TEXT,
    "invoiceReference" TEXT,
    "partsCostCents" INTEGER NOT NULL DEFAULT 0,
    "laborCostCents" INTEGER NOT NULL DEFAULT 0,
    "totalCostCents" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL,
    "notes" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FleetMaintenance_fleetUnitId_fkey" FOREIGN KEY ("fleetUnitId") REFERENCES "FleetUnit" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FleetMaintenance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FleetTrip" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tripCode" TEXT NOT NULL,
    "fleetUnitId" TEXT NOT NULL,
    "driverName" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "departureDate" TEXT NOT NULL,
    "returnDate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'COMPLETADO',
    "startOdometerKm" INTEGER NOT NULL,
    "endOdometerKm" INTEGER NOT NULL,
    "distanceKm" INTEGER NOT NULL,
    "cargoDescription" TEXT,
    "fuelGallonsMilli" INTEGER NOT NULL DEFAULT 0,
    "fuelCostCents" INTEGER NOT NULL DEFAULT 0,
    "perDiemCents" INTEGER NOT NULL DEFAULT 0,
    "tollsCents" INTEGER NOT NULL DEFAULT 0,
    "otherExpensesCents" INTEGER NOT NULL DEFAULT 0,
    "freightRevenueCents" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FleetTrip_fleetUnitId_fkey" FOREIGN KEY ("fleetUnitId") REFERENCES "FleetUnit" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FleetTrip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FleetExpense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fleetUnitId" TEXT NOT NULL,
    "fleetTripId" TEXT,
    "expenseDate" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "driverName" TEXT,
    "reference" TEXT,
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "fuelGallonsMilli" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FleetExpense_fleetUnitId_fkey" FOREIGN KEY ("fleetUnitId") REFERENCES "FleetUnit" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FleetExpense_fleetTripId_fkey" FOREIGN KEY ("fleetTripId") REFERENCES "FleetTrip" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FleetExpense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "FleetUnit_unitCode_key" ON "FleetUnit"("unitCode");

-- CreateIndex
CREATE UNIQUE INDEX "FleetUnit_plateNumber_key" ON "FleetUnit"("plateNumber");

-- CreateIndex
CREATE INDEX "FleetUnit_status_idx" ON "FleetUnit"("status");

-- CreateIndex
CREATE INDEX "FleetUnit_unitType_idx" ON "FleetUnit"("unitType");

-- CreateIndex
CREATE INDEX "FleetMaintenance_fleetUnitId_scheduledDate_idx" ON "FleetMaintenance"("fleetUnitId", "scheduledDate");

-- CreateIndex
CREATE INDEX "FleetMaintenance_status_idx" ON "FleetMaintenance"("status");

-- CreateIndex
CREATE UNIQUE INDEX "FleetTrip_tripCode_key" ON "FleetTrip"("tripCode");

-- CreateIndex
CREATE INDEX "FleetTrip_fleetUnitId_departureDate_idx" ON "FleetTrip"("fleetUnitId", "departureDate");

-- CreateIndex
CREATE INDEX "FleetTrip_status_idx" ON "FleetTrip"("status");

-- CreateIndex
CREATE INDEX "FleetExpense_fleetUnitId_expenseDate_idx" ON "FleetExpense"("fleetUnitId", "expenseDate");

-- CreateIndex
CREATE INDEX "FleetExpense_category_idx" ON "FleetExpense"("category");
