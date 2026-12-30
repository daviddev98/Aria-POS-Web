-- CreateTable
CREATE TABLE "FixedAsset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assetCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "location" TEXT,
    "serialNumber" TEXT,
    "supplierName" TEXT,
    "invoiceReference" TEXT,
    "acquisitionDate" TEXT NOT NULL,
    "acquisitionCostCents" INTEGER NOT NULL,
    "residualValueCents" INTEGER NOT NULL,
    "usefulLifeYears" INTEGER NOT NULL,
    "depreciationMethod" TEXT NOT NULL DEFAULT 'LINEA_RECTA',
    "status" TEXT NOT NULL DEFAULT 'ACTIVO',
    "disposalDate" TEXT,
    "disposalReason" TEXT,
    "disposalAmountCents" INTEGER,
    "notes" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FixedAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Company" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rtn" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "tradeName" TEXT NOT NULL,
    "headquartersAddress" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emissionModality" TEXT NOT NULL DEFAULT 'AUTOIMPRESOR',
    "printerName" TEXT,
    "printerRtn" TEXT,
    "printerCertificate" TEXT,
    "fiscalMode" TEXT NOT NULL DEFAULT 'CAI_LOCAL',
    "consumerFinalThresholdCents" INTEGER NOT NULL DEFAULT 1000000,
    "caiWarnPercent" INTEGER NOT NULL DEFAULT 20,
    "caiCritPercent" INTEGER NOT NULL DEFAULT 5,
    "caiWarnDays" INTEGER NOT NULL DEFAULT 30,
    "caiCritDays" INTEGER NOT NULL DEFAULT 7,
    "socialCapitalCents" INTEGER NOT NULL DEFAULT 150000000,
    "priorLegalReserveCents" INTEGER NOT NULL DEFAULT 12000000,
    "openingCashCents" INTEGER NOT NULL DEFAULT 45000000,
    "applySolidarityContribution" BOOLEAN NOT NULL DEFAULT true,
    "isDemoMode" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Company" ("caiCritDays", "caiCritPercent", "caiWarnDays", "caiWarnPercent", "consumerFinalThresholdCents", "createdAt", "email", "emissionModality", "fiscalMode", "headquartersAddress", "id", "isDemoMode", "legalName", "phone", "printerCertificate", "printerName", "printerRtn", "rtn", "tradeName", "updatedAt") SELECT "caiCritDays", "caiCritPercent", "caiWarnDays", "caiWarnPercent", "consumerFinalThresholdCents", "createdAt", "email", "emissionModality", "fiscalMode", "headquartersAddress", "id", "isDemoMode", "legalName", "phone", "printerCertificate", "printerName", "printerRtn", "rtn", "tradeName", "updatedAt" FROM "Company";
DROP TABLE "Company";
ALTER TABLE "new_Company" RENAME TO "Company";
CREATE UNIQUE INDEX "Company_rtn_key" ON "Company"("rtn");
CREATE TABLE "new_Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'UND',
    "unitPriceCents" INTEGER NOT NULL,
    "unitCostCents" INTEGER NOT NULL DEFAULT 0,
    "taxTreatment" TEXT NOT NULL,
    "priceIncludesIsv" BOOLEAN NOT NULL DEFAULT false,
    "stockMilliUnits" INTEGER NOT NULL DEFAULT 0,
    "minStockMilliUnits" INTEGER NOT NULL DEFAULT 5000,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Product" ("category", "createdAt", "id", "isActive", "minStockMilliUnits", "name", "priceIncludesIsv", "sku", "stockMilliUnits", "taxTreatment", "unit", "unitPriceCents", "updatedAt") SELECT "category", "createdAt", "id", "isActive", "minStockMilliUnits", "name", "priceIncludesIsv", "sku", "stockMilliUnits", "taxTreatment", "unit", "unitPriceCents", "updatedAt" FROM "Product";
DROP TABLE "Product";
ALTER TABLE "new_Product" RENAME TO "Product";
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "FixedAsset_assetCode_key" ON "FixedAsset"("assetCode");

-- CreateIndex
CREATE INDEX "FixedAsset_category_idx" ON "FixedAsset"("category");

-- CreateIndex
CREATE INDEX "FixedAsset_status_idx" ON "FixedAsset"("status");
