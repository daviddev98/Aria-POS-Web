-- CreateTable
CREATE TABLE "PayableInstallment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "payableId" TEXT NOT NULL,
    "installmentNumber" INTEGER NOT NULL,
    "dueDate" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "paidAmountCents" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "PayableInstallment_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "Payable" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Payable" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseId" TEXT,
    "supplierId" TEXT NOT NULL,
    "payableType" TEXT NOT NULL DEFAULT 'CORRIENTE',
    "documentReference" TEXT NOT NULL,
    "description" TEXT,
    "originalAmountCents" INTEGER NOT NULL,
    "paidAmountCents" INTEGER NOT NULL DEFAULT 0,
    "installmentCount" INTEGER NOT NULL DEFAULT 1,
    "installmentFrequency" TEXT,
    "interestRateBps" INTEGER NOT NULL DEFAULT 0,
    "issueDate" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payable_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Payable_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Payable" ("createdAt", "description", "documentReference", "dueDate", "id", "issueDate", "notes", "originalAmountCents", "paidAmountCents", "purchaseId", "supplierId") SELECT "createdAt", "description", "documentReference", "dueDate", "id", "issueDate", "notes", "originalAmountCents", "paidAmountCents", "purchaseId", "supplierId" FROM "Payable";
DROP TABLE "Payable";
ALTER TABLE "new_Payable" RENAME TO "Payable";
CREATE UNIQUE INDEX "Payable_purchaseId_key" ON "Payable"("purchaseId");
CREATE INDEX "Payable_dueDate_idx" ON "Payable"("dueDate");
CREATE INDEX "Payable_payableType_idx" ON "Payable"("payableType");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "PayableInstallment_dueDate_idx" ON "PayableInstallment"("dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "PayableInstallment_payableId_installmentNumber_key" ON "PayableInstallment"("payableId", "installmentNumber");
