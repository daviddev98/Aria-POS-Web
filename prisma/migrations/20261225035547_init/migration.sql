-- CreateTable
CREATE TABLE "Company" (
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
    "isDemoMode" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Establishment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    CONSTRAINT "Establishment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EmissionPoint" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "establishmentId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "EmissionPoint_establishmentId_fkey" FOREIGN KEY ("establishmentId") REFERENCES "Establishment" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CaiAuthorization" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "emissionPointId" TEXT NOT NULL,
    "documentTypeCode" TEXT NOT NULL,
    "cai" TEXT NOT NULL,
    "rangeStart" INTEGER NOT NULL,
    "rangeEnd" INTEGER NOT NULL,
    "nextCorrelative" INTEGER NOT NULL,
    "expirationDate" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CaiAuthorization_emissionPointId_fkey" FOREIGN KEY ("emissionPointId") REFERENCES "EmissionPoint" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rtn" TEXT,
    "idType" TEXT,
    "idNumber" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "exemptPurchaseOrderNumber" TEXT,
    "exoneratedRegistryCertificate" TEXT,
    "sagRegistryNumber" TEXT,
    "creditLimitCents" INTEGER NOT NULL DEFAULT 0,
    "creditDays" INTEGER NOT NULL DEFAULT 30,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'UND',
    "unitPriceCents" INTEGER NOT NULL,
    "taxTreatment" TEXT NOT NULL,
    "priceIncludesIsv" BOOLEAN NOT NULL DEFAULT false,
    "stockMilliUnits" INTEGER NOT NULL DEFAULT 0,
    "minStockMilliUnits" INTEGER NOT NULL DEFAULT 5000,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CashSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "emissionPointId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ABIERTA',
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" DATETIME,
    "openingFundCents" INTEGER NOT NULL,
    "expectedCashCents" INTEGER,
    "countedCashCents" INTEGER,
    "differenceCents" INTEGER,
    "closeStatus" TEXT,
    "denominationsJson" TEXT,
    "notes" TEXT,
    CONSTRAINT "CashSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CashSession_emissionPointId_fkey" FOREIGN KEY ("emissionPointId") REFERENCES "EmissionPoint" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CashMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cashSessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CashMovement_cashSessionId_fkey" FOREIGN KEY ("cashSessionId") REFERENCES "CashSession" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CashMovement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentTypeCode" TEXT NOT NULL DEFAULT '01',
    "documentNumber" TEXT NOT NULL,
    "correlative" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'EMITIDA',
    "issuedAt" DATETIME NOT NULL,
    "issueDateHonduras" TEXT NOT NULL,
    "emissionPointId" TEXT NOT NULL,
    "caiAuthorizationId" TEXT NOT NULL,
    "customerId" TEXT,
    "cashSessionId" TEXT,
    "userId" TEXT NOT NULL,
    "issuerRtn" TEXT NOT NULL,
    "issuerLegalName" TEXT NOT NULL,
    "issuerTradeName" TEXT NOT NULL,
    "issuerHeadquartersAddress" TEXT NOT NULL,
    "issuerEstablishmentCode" TEXT NOT NULL,
    "issuerEstablishmentAddress" TEXT NOT NULL,
    "issuerEmissionPointCode" TEXT NOT NULL,
    "issuerPhone" TEXT NOT NULL,
    "issuerEmail" TEXT NOT NULL,
    "issuerModality" TEXT NOT NULL,
    "issuerPrinterName" TEXT,
    "issuerPrinterRtn" TEXT,
    "issuerPrinterCertificate" TEXT,
    "caiSnapshot" TEXT NOT NULL,
    "caiRangeStartFormatted" TEXT NOT NULL,
    "caiRangeEndFormatted" TEXT NOT NULL,
    "caiExpirationDate" TEXT NOT NULL,
    "customerTypeSnapshot" TEXT NOT NULL,
    "customerNameSnapshot" TEXT NOT NULL,
    "customerRtnSnapshot" TEXT,
    "customerIdTypeSnapshot" TEXT,
    "customerIdNumberSnapshot" TEXT,
    "customerAddressSnapshot" TEXT,
    "exemptPurchaseOrderNumber" TEXT,
    "exoneratedRegistryCertificate" TEXT,
    "sagRegistryNumber" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'HNL',
    "exchangeRate" REAL,
    "hasElectronicPayment" BOOLEAN NOT NULL DEFAULT false,
    "grossAmountCents" INTEGER NOT NULL,
    "discountsAndRebatesCents" INTEGER NOT NULL,
    "subtotalCents" INTEGER NOT NULL,
    "exoneratedAmountCents" INTEGER NOT NULL,
    "exemptAmountCents" INTEGER NOT NULL,
    "zeroRateAmountCents" INTEGER NOT NULL,
    "taxableBase15Cents" INTEGER NOT NULL,
    "taxableBase18Cents" INTEGER NOT NULL,
    "isv15Cents" INTEGER NOT NULL,
    "isv18Cents" INTEGER NOT NULL,
    "totalTaxCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "amountInWords" TEXT NOT NULL,
    "changeCents" INTEGER NOT NULL DEFAULT 0,
    "isCreditSale" BOOLEAN NOT NULL DEFAULT false,
    "cancelledAt" DATETIME,
    "cancellationReason" TEXT,
    "cancelledByUserId" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "Invoice_emissionPointId_fkey" FOREIGN KEY ("emissionPointId") REFERENCES "EmissionPoint" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Invoice_caiAuthorizationId_fkey" FOREIGN KEY ("caiAuthorizationId") REFERENCES "CaiAuthorization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Invoice_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_cashSessionId_fkey" FOREIGN KEY ("cashSessionId") REFERENCES "CashSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "InvoiceLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "productId" TEXT,
    "sku" TEXT,
    "description" TEXT NOT NULL,
    "quantity" TEXT NOT NULL,
    "unitPriceCents" INTEGER NOT NULL,
    "taxTreatment" TEXT NOT NULL,
    "priceIncludesIsv" BOOLEAN NOT NULL,
    "lineDiscountCents" INTEGER NOT NULL DEFAULT 0,
    "proratedGlobalDiscountCents" INTEGER NOT NULL DEFAULT 0,
    "netBaseCents" INTEGER NOT NULL,
    "lineIsvCents" INTEGER NOT NULL,
    "lineTotalCents" INTEGER NOT NULL,
    CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InvoiceLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "InvoiceTaxSummary" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "taxTreatment" TEXT NOT NULL,
    "taxableBaseCents" INTEGER NOT NULL,
    "taxRatePercent" INTEGER NOT NULL,
    "taxAmountCents" INTEGER NOT NULL,
    CONSTRAINT "InvoiceTaxSummary_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "cashSessionId" TEXT,
    "method" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "reference" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_cashSessionId_fkey" FOREIGN KEY ("cashSessionId") REFERENCES "CashSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CreditNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentTypeCode" TEXT NOT NULL DEFAULT '07',
    "documentNumber" TEXT NOT NULL,
    "correlative" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'EMITIDA',
    "issuedAt" DATETIME NOT NULL,
    "issueDateHonduras" TEXT NOT NULL,
    "originInvoiceId" TEXT NOT NULL,
    "originDocumentNumber" TEXT NOT NULL,
    "originCai" TEXT NOT NULL,
    "originIssueDate" TEXT NOT NULL,
    "caiAuthorizationId" TEXT NOT NULL,
    "caiSnapshot" TEXT NOT NULL,
    "caiRangeStartFormatted" TEXT NOT NULL,
    "caiRangeEndFormatted" TEXT NOT NULL,
    "caiExpirationDate" TEXT NOT NULL,
    "customerNameSnapshot" TEXT NOT NULL,
    "customerRtnSnapshot" TEXT,
    "receiverName" TEXT,
    "receiverId" TEXT,
    "reason" TEXT NOT NULL,
    "restockInventory" BOOLEAN NOT NULL DEFAULT false,
    "subtotalCents" INTEGER NOT NULL,
    "exoneratedAmountCents" INTEGER NOT NULL,
    "exemptAmountCents" INTEGER NOT NULL,
    "zeroRateAmountCents" INTEGER NOT NULL,
    "taxableBase15Cents" INTEGER NOT NULL,
    "taxableBase18Cents" INTEGER NOT NULL,
    "isv15Cents" INTEGER NOT NULL,
    "isv18Cents" INTEGER NOT NULL,
    "totalTaxCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "amountInWords" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "CreditNote_originInvoiceId_fkey" FOREIGN KEY ("originInvoiceId") REFERENCES "Invoice" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CreditNote_caiAuthorizationId_fkey" FOREIGN KEY ("caiAuthorizationId") REFERENCES "CaiAuthorization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CreditNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DebitNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentTypeCode" TEXT NOT NULL DEFAULT '08',
    "documentNumber" TEXT NOT NULL,
    "correlative" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'EMITIDA',
    "issuedAt" DATETIME NOT NULL,
    "issueDateHonduras" TEXT NOT NULL,
    "originInvoiceId" TEXT NOT NULL,
    "originDocumentNumber" TEXT NOT NULL,
    "originCai" TEXT NOT NULL,
    "originIssueDate" TEXT NOT NULL,
    "caiAuthorizationId" TEXT NOT NULL,
    "caiSnapshot" TEXT NOT NULL,
    "caiRangeStartFormatted" TEXT NOT NULL,
    "caiRangeEndFormatted" TEXT NOT NULL,
    "caiExpirationDate" TEXT NOT NULL,
    "customerNameSnapshot" TEXT NOT NULL,
    "customerRtnSnapshot" TEXT,
    "reason" TEXT NOT NULL,
    "subtotalCents" INTEGER NOT NULL,
    "exoneratedAmountCents" INTEGER NOT NULL,
    "exemptAmountCents" INTEGER NOT NULL,
    "zeroRateAmountCents" INTEGER NOT NULL,
    "taxableBase15Cents" INTEGER NOT NULL,
    "taxableBase18Cents" INTEGER NOT NULL,
    "isv15Cents" INTEGER NOT NULL,
    "isv18Cents" INTEGER NOT NULL,
    "totalTaxCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "amountInWords" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "DebitNote_originInvoiceId_fkey" FOREIGN KEY ("originInvoiceId") REFERENCES "Invoice" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DebitNote_caiAuthorizationId_fkey" FOREIGN KEY ("caiAuthorizationId") REFERENCES "CaiAuthorization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DebitNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "NoteLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "creditNoteId" TEXT,
    "debitNoteId" TEXT,
    "productId" TEXT,
    "description" TEXT NOT NULL,
    "quantity" TEXT NOT NULL,
    "unitPriceCents" INTEGER NOT NULL,
    "taxTreatment" TEXT NOT NULL,
    "priceIncludesIsv" BOOLEAN NOT NULL,
    "netBaseCents" INTEGER NOT NULL,
    "lineIsvCents" INTEGER NOT NULL,
    "lineTotalCents" INTEGER NOT NULL,
    CONSTRAINT "NoteLine_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "NoteLine_debitNoteId_fkey" FOREIGN KEY ("debitNoteId") REFERENCES "DebitNote" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "NoteLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Receivable" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "originalAmountCents" INTEGER NOT NULL,
    "paidAmountCents" INTEGER NOT NULL DEFAULT 0,
    "dueDate" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Receivable_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Receivable_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReceivablePayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receivableId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "paidAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "cashSessionId" TEXT,
    CONSTRAINT "ReceivablePayment_receivableId_fkey" FOREIGN KEY ("receivableId") REFERENCES "Receivable" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ReceivablePayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ReceivablePayment_cashSessionId_fkey" FOREIGN KEY ("cashSessionId") REFERENCES "CashSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rtn" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Purchase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "supplierId" TEXT NOT NULL,
    "documentClass" TEXT NOT NULL,
    "cai" TEXT,
    "documentNumber" TEXT NOT NULL,
    "issueDate" TEXT NOT NULL,
    "accountingDate" TEXT NOT NULL,
    "oceNumber" TEXT,
    "resolutionNumber" TEXT,
    "exemptAmountCents" INTEGER NOT NULL DEFAULT 0,
    "exoneratedAmountCents" INTEGER NOT NULL DEFAULT 0,
    "taxableBase15Cents" INTEGER NOT NULL DEFAULT 0,
    "taxableBase18Cents" INTEGER NOT NULL DEFAULT 0,
    "isv15Cents" INTEGER NOT NULL DEFAULT 0,
    "isv18Cents" INTEGER NOT NULL DEFAULT 0,
    "totalCents" INTEGER NOT NULL DEFAULT 0,
    "costAmountCents" INTEGER NOT NULL DEFAULT 0,
    "expenseAmountCents" INTEGER NOT NULL DEFAULT 0,
    "nonDeductibleAmountCents" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Purchase_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Purchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLogEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sequence" INTEGER NOT NULL,
    "eventType" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "previousHash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "createdAtIso" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorName" TEXT
);

-- CreateIndex
CREATE UNIQUE INDEX "Company_rtn_key" ON "Company"("rtn");

-- CreateIndex
CREATE UNIQUE INDEX "Establishment_companyId_code_key" ON "Establishment"("companyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "EmissionPoint_establishmentId_code_key" ON "EmissionPoint"("establishmentId", "code");

-- CreateIndex
CREATE INDEX "CaiAuthorization_emissionPointId_documentTypeCode_isActive_idx" ON "CaiAuthorization"("emissionPointId", "documentTypeCode", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_documentNumber_key" ON "Invoice"("documentNumber");

-- CreateIndex
CREATE INDEX "Invoice_issueDateHonduras_idx" ON "Invoice"("issueDateHonduras");

-- CreateIndex
CREATE INDEX "Invoice_status_idx" ON "Invoice"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_documentNumber_key" ON "CreditNote"("documentNumber");

-- CreateIndex
CREATE INDEX "CreditNote_issueDateHonduras_idx" ON "CreditNote"("issueDateHonduras");

-- CreateIndex
CREATE UNIQUE INDEX "DebitNote_documentNumber_key" ON "DebitNote"("documentNumber");

-- CreateIndex
CREATE INDEX "DebitNote_issueDateHonduras_idx" ON "DebitNote"("issueDateHonduras");

-- CreateIndex
CREATE UNIQUE INDEX "Receivable_invoiceId_key" ON "Receivable"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_rtn_key" ON "Supplier"("rtn");

-- CreateIndex
CREATE INDEX "Purchase_accountingDate_idx" ON "Purchase"("accountingDate");

-- CreateIndex
CREATE UNIQUE INDEX "AuditLogEntry_sequence_key" ON "AuditLogEntry"("sequence");
