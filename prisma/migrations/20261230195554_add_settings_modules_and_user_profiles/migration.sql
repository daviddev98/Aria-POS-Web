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
    "defaultCurrency" TEXT NOT NULL DEFAULT 'HNL',
    "timezone" TEXT NOT NULL DEFAULT 'America/Tegucigalpa',
    "showQuickPosButton" BOOLEAN NOT NULL DEFAULT true,
    "enableGuidedTours" BOOLEAN NOT NULL DEFAULT true,
    "moduleConfigJson" TEXT,
    "isDemoMode" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Company" ("applySolidarityContribution", "caiCritDays", "caiCritPercent", "caiWarnDays", "caiWarnPercent", "consumerFinalThresholdCents", "createdAt", "email", "emissionModality", "fiscalMode", "headquartersAddress", "id", "isDemoMode", "legalName", "openingCashCents", "phone", "printerCertificate", "printerName", "printerRtn", "priorLegalReserveCents", "rtn", "socialCapitalCents", "tradeName", "updatedAt") SELECT "applySolidarityContribution", "caiCritDays", "caiCritPercent", "caiWarnDays", "caiWarnPercent", "consumerFinalThresholdCents", "createdAt", "email", "emissionModality", "fiscalMode", "headquartersAddress", "id", "isDemoMode", "legalName", "openingCashCents", "phone", "printerCertificate", "printerName", "printerRtn", "priorLegalReserveCents", "rtn", "socialCapitalCents", "tradeName", "updatedAt" FROM "Company";
DROP TABLE "Company";
ALTER TABLE "new_Company" RENAME TO "Company";
CREATE UNIQUE INDEX "Company_rtn_key" ON "Company"("rtn");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "phone" TEXT,
    "jobTitle" TEXT,
    "department" TEXT,
    "authProvider" TEXT NOT NULL DEFAULT 'LOCAL',
    "externalAuthId" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_User" ("createdAt", "email", "id", "isActive", "name", "role") SELECT "createdAt", "email", "id", "isActive", "name", "role" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
