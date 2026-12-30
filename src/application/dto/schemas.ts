import { z } from "zod";

export const taxTreatmentSchema = z.enum([
  "GRAVADO_15",
  "GRAVADO_18",
  "EXENTO",
  "EXONERADO",
  "TASA_CERO",
]);

export const customerFiscalTypeSchema = z.enum([
  "CONSUMIDOR_FINAL",
  "OBLIGADO_TRIBUTARIO",
  "EXONERADO",
]);

export const paymentMethodSchema = z.enum(["EFECTIVO", "TARJETA", "TRANSFERENCIA", "CREDITO"]);

export const emitInvoiceLineSchema = z.object({
  productId: z.string().optional(),
  sku: z.string().optional(),
  description: z.string().trim().min(1, "La descripción es obligatoria."),
  quantity: z.union([z.number().positive(), z.string().regex(/^\d+(\.\d{1,3})?$/)]),
  unitPriceCents: z.number().int().nonnegative(),
  taxTreatment: taxTreatmentSchema,
  priceIncludesIsv: z.boolean().default(false),
  lineDiscountCents: z.number().int().nonnegative().default(0),
});

export const emitInvoiceSchema = z.object({
  userId: z.string().min(1),
  emissionPointId: z.string().min(1),
  cashSessionId: z.string().optional().nullable(),
  customerId: z.string().optional().nullable(),
  customerType: customerFiscalTypeSchema,
  customerName: z.string().trim().optional().nullable(),
  customerRtn: z.string().trim().optional().nullable(),
  customerIdType: z.string().trim().optional().nullable(),
  customerIdNumber: z.string().trim().optional().nullable(),
  customerAddress: z.string().trim().optional().nullable(),
  exemptPurchaseOrderNumber: z.string().trim().optional().nullable(),
  exoneratedRegistryCertificate: z.string().trim().optional().nullable(),
  sagRegistryNumber: z.string().trim().optional().nullable(),
  currency: z.string().trim().default("HNL"),
  exchangeRate: z.number().positive().optional().nullable(),
  globalDiscountCents: z.number().int().nonnegative().default(0),
  creditDays: z.number().int().positive().max(365).optional(),
  lines: z.array(emitInvoiceLineSchema).min(1, "Debe agregar al menos un producto."),
  payments: z
    .array(
      z.object({
        method: paymentMethodSchema,
        amountCents: z.number().int().positive(),
        reference: z.string().trim().optional().nullable(),
      }),
    )
    .min(1, "Debe indicar al menos un pago."),
});

export type EmitInvoiceDto = z.infer<typeof emitInvoiceSchema>;

export const cancelInvoiceSchema = z.object({
  invoiceId: z.string().min(1),
  userId: z.string().min(1),
  reason: z.string().trim().min(3, "Debe indicar el motivo de la anulación."),
});

export const emitNoteLineSchema = z.object({
  productId: z.string().optional().nullable(),
  description: z.string().trim().min(1),
  quantity: z.union([z.number().positive(), z.string().regex(/^\d+(\.\d{1,3})?$/)]),
  unitPriceCents: z.number().int().nonnegative(),
  taxTreatment: taxTreatmentSchema,
  priceIncludesIsv: z.boolean().default(false),
});

export const emitCreditNoteSchema = z.object({
  originInvoiceId: z.string().min(1),
  userId: z.string().min(1),
  reason: z.string().trim().min(3, "El motivo de la nota de crédito es obligatorio."),
  receiverName: z.string().trim().optional().nullable(),
  receiverId: z.string().trim().optional().nullable(),
  restockInventory: z.boolean().default(false),
  lines: z.array(emitNoteLineSchema).min(1, "Debe detallar al menos una línea."),
});

export const emitDebitNoteSchema = z.object({
  originInvoiceId: z.string().min(1),
  userId: z.string().min(1),
  reason: z.string().trim().min(3, "El motivo de la nota de débito es obligatorio."),
  lines: z.array(emitNoteLineSchema).min(1, "Debe detallar al menos una línea."),
});

export const createCaiAuthorizationSchema = z.object({
  userId: z.string().min(1),
  emissionPointId: z.string().min(1),
  documentTypeCode: z.string().min(2).max(2),
  cai: z.string().trim().min(1, "El CAI es obligatorio."),
  rangeStart: z.number().int().min(1).max(99_999_999),
  rangeEnd: z.number().int().min(1).max(99_999_999),
  expirationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use formato YYYY-MM-DD."),
  activateImmediately: z.boolean().default(true),
});

export const openCashSessionSchema = z.object({
  userId: z.string().min(1),
  emissionPointId: z.string().min(1),
  openingFundCents: z.number().int().nonnegative(),
  notes: z.string().trim().optional().nullable(),
});

export const cashMovementSchema = z.object({
  cashSessionId: z.string().min(1),
  userId: z.string().min(1),
  type: z.enum(["INGRESO", "RETIRO"]),
  amountCents: z.number().int().positive(),
  reason: z.string().trim().min(3, "Debe indicar el motivo del movimiento."),
});

export const closeCashSessionSchema = z.object({
  cashSessionId: z.string().min(1),
  userId: z.string().min(1),
  denominations: z.array(
    z.object({
      denominationCents: z.number().int().positive(),
      quantity: z.number().int().nonnegative(),
    }),
  ),
  notes: z.string().trim().optional().nullable(),
});

export const recordReceivablePaymentSchema = z.object({
  receivableId: z.string().min(1),
  userId: z.string().min(1),
  cashSessionId: z.string().optional().nullable(),
  bankAccountId: z.string().optional().nullable(),
  amountCents: z.number().int().positive(),
  method: z.enum(["EFECTIVO", "TARJETA", "TRANSFERENCIA"]),
  reference: z.string().trim().optional().nullable(),
});

export const createPurchaseSchema = z.object({
  userId: z.string().min(1),
  supplierRtn: z.string().trim().min(1),
  supplierName: z.string().trim().min(2, "Nombre del proveedor requerido."),
  documentClass: z.enum(["FA", "OC"]),
  cai: z.string().trim().optional().nullable(),
  documentNumber: z.string().trim().min(1, "Número de documento requerido."),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  accountingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  oceNumber: z.string().trim().optional().nullable(),
  resolutionNumber: z.string().trim().optional().nullable(),
  exemptAmountCents: z.number().int().nonnegative().default(0),
  exoneratedAmountCents: z.number().int().nonnegative().default(0),
  taxableBase15Cents: z.number().int().nonnegative().default(0),
  taxableBase18Cents: z.number().int().nonnegative().default(0),
  costAmountCents: z.number().int().nonnegative().default(0),
  expenseAmountCents: z.number().int().nonnegative().default(0),
  nonDeductibleAmountCents: z.number().int().nonnegative().default(0),
  notes: z.string().trim().optional().nullable(),
  isCreditPurchase: z.boolean().default(false),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  installmentCount: z.number().int().min(1).max(120).default(1),
  installmentFrequency: z.enum(["MENSUAL", "QUINCENAL", "SEMANAL"]).default("MENSUAL"),
});

export const createPayableSchema = z.object({
  userId: z.string().min(1),
  supplierId: z.string().optional().nullable(),
  supplierRtn: z.string().trim().optional().nullable(),
  supplierName: z.string().trim().optional().nullable(),
  supplierPhone: z.string().trim().optional().nullable(),
  purchaseId: z.string().optional().nullable(),
  payableType: z.enum(["CORRIENTE", "CREDITO"]).default("CORRIENTE"),
  documentReference: z.string().trim().min(1, "La referencia del documento es obligatoria."),
  description: z.string().trim().optional().nullable(),
  originalAmountCents: z.number().int().positive("El monto debe ser mayor que cero."),
  installmentCount: z.number().int().min(1).max(120).default(1),
  installmentFrequency: z.enum(["MENSUAL", "QUINCENAL", "SEMANAL"]).optional().nullable(),
  interestRateBps: z.number().int().min(0).max(10000).default(0),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de emisión inválida."),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de vencimiento inválida."),
  notes: z.string().trim().optional().nullable(),
});

export const recordPayablePaymentSchema = z.object({
  payableId: z.string().min(1),
  userId: z.string().min(1),
  cashSessionId: z.string().optional().nullable(),
  bankAccountId: z.string().optional().nullable(),
  amountCents: z.number().int().positive("El monto del pago debe ser mayor que cero."),
  method: z.enum(["EFECTIVO", "TRANSFERENCIA", "CHEQUE", "TARJETA"]),
  reference: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  deductFromCashSession: z.boolean().default(false),
});

export const fixedAssetCategorySchema = z.enum([
  "TERRENO",
  "EDIFICIO",
  "MAQUINARIA",
  "MOBILIARIO",
  "VEHICULO",
  "COMPUTO",
  "HERRAMIENTAS",
]);

export const createFixedAssetSchema = z.object({
  userId: z.string().min(1),
  assetCode: z.string().trim().min(2, "El código del activo es obligatorio."),
  name: z.string().trim().min(3, "La descripción del activo es obligatoria."),
  category: fixedAssetCategorySchema,
  location: z.string().trim().optional().nullable(),
  serialNumber: z.string().trim().optional().nullable(),
  supplierName: z.string().trim().optional().nullable(),
  invoiceReference: z.string().trim().optional().nullable(),
  acquisitionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de adquisición inválida."),
  acquisitionCostCents: z.number().int().positive("El costo debe ser mayor que cero."),
  residualValueCents: z.number().int().nonnegative().optional(),
  usefulLifeYears: z.number().int().min(0).max(100).optional(),
  notes: z.string().trim().optional().nullable(),
});

export const disposeFixedAssetSchema = z.object({
  assetId: z.string().min(1),
  userId: z.string().min(1),
  disposalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de baja inválida."),
  disposalReason: z.string().trim().min(3, "Debe indicar el motivo de la baja."),
  disposalAmountCents: z.number().int().nonnegative().default(0),
});

export const updateAccountingConfigSchema = z.object({
  userId: z.string().min(1),
  socialCapitalCents: z.number().int().nonnegative(),
  priorLegalReserveCents: z.number().int().nonnegative(),
  openingCashCents: z.number().int().nonnegative(),
  applySolidarityContribution: z.boolean(),
});

export const bankAccountTypeSchema = z.enum(["CHEQUES", "AHORRO", "PLANILLA"]);
export const bankTransactionDirectionSchema = z.enum(["INGRESO", "EGRESO"]);
export const bankPaymentInstrumentSchema = z.enum([
  "DEPOSITO",
  "TRANSFERENCIA",
  "CHEQUE",
  "TARJETA_POS",
  "NOTA_DEBITO_BANCARIA",
  "NOTA_CREDITO_BANCARIA",
]);
export const bankTransactionCategorySchema = z.enum([
  "DEPOSITO_CAJA",
  "COBRO_CLIENTE",
  "LIQUIDACION_POS",
  "TRANSFERENCIA_ENTRADA",
  "INTERES_BANCARIO",
  "OTRO_INGRESO",
  "PAGO_PROVEEDOR",
  "PAGO_IMPUESTOS_SAR",
  "PAGO_PLANILLA",
  "GASTO_OPERATIVO",
  "COMISION_BANCARIA",
  "RETIRO_A_CAJA",
  "TRANSFERENCIA_SALIDA",
  "OTRO_EGRESO",
]);

export const createBankAccountSchema = z.object({
  userId: z.string().min(1),
  accountCode: z.string().trim().min(3, "El código contable es obligatorio (ej. 1102-04)."),
  bankName: z.string().trim().min(2, "Seleccione o ingrese el nombre del banco."),
  accountName: z.string().trim().min(3, "El alias o nombre de cuenta es obligatorio."),
  accountNumber: z.string().trim().min(4, "El número de cuenta es obligatorio."),
  accountType: bankAccountTypeSchema.default("CHEQUES"),
  openingBalanceCents: z.number().int().nonnegative().default(0),
  openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de apertura inválida."),
  isDefault: z.boolean().default(false),
  notes: z.string().trim().optional().nullable(),
});

export const toggleBankAccountActiveSchema = z.object({
  bankAccountId: z.string().min(1),
  userId: z.string().min(1),
  isActive: z.boolean(),
});

export const recordBankTransactionSchema = z.object({
  bankAccountId: z.string().min(1),
  userId: z.string().min(1),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha del movimiento inválida."),
  direction: bankTransactionDirectionSchema,
  category: bankTransactionCategorySchema,
  paymentInstrument: bankPaymentInstrumentSchema,
  reference: z.string().trim().optional().nullable(),
  counterparty: z.string().trim().optional().nullable(),
  description: z.string().trim().min(3, "La descripción del movimiento es obligatoria."),
  amountCents: z.number().int().positive("El monto debe ser mayor que cero."),
  isReconciled: z.boolean().default(false),
  syncCashSessionId: z.string().optional().nullable(),
});

export const transferBetweenBankAccountsSchema = z.object({
  fromBankAccountId: z.string().min(1),
  toBankAccountId: z.string().min(1),
  userId: z.string().min(1),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha del traspaso inválida."),
  amountCents: z.number().int().positive("El monto a transferir debe ser mayor que cero."),
  reference: z.string().trim().optional().nullable(),
  description: z.string().trim().min(3, "El concepto del traspaso es obligatorio."),
  isReconciled: z.boolean().default(false),
});

export const toggleBankTransactionReconciledSchema = z.object({
  transactionId: z.string().min(1),
  userId: z.string().min(1),
  isReconciled: z.boolean(),
  reconciledDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
});

export const voidBankTransactionSchema = z.object({
  transactionId: z.string().min(1),
  userId: z.string().min(1),
  reason: z.string().trim().min(3, "Indique el motivo de anulación."),
});

export const saveBankReconciliationSchema = z.object({
  bankAccountId: z.string().min(1),
  userId: z.string().min(1),
  cutoffDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de corte inválida."),
  statementBalanceCents: z.number().int(),
  notes: z.string().trim().optional().nullable(),
});

export const updateFiscalConfigSchema = z.object({
  userId: z.string().min(1),
  fiscalMode: z.enum(["CAI_LOCAL", "SAR_ELECTRONIC_739_2026"]),
  consumerFinalThresholdCents: z.number().int().positive(),
  caiWarnPercent: z.number().int().min(1).max(99),
  caiCritPercent: z.number().int().min(1).max(99),
  caiWarnDays: z.number().int().min(1).max(365),
  caiCritDays: z.number().int().min(1).max(365),
  emissionModality: z.enum(["AUTOIMPRESOR", "IMPRENTA"]),
  printerName: z.string().trim().optional().nullable(),
  printerRtn: z.string().trim().optional().nullable(),
  printerCertificate: z.string().trim().optional().nullable(),
});

export const createCustomerSchema = z.object({
  customerType: customerFiscalTypeSchema,
  name: z.string().trim().min(2, "El nombre o razón social es obligatorio."),
  rtn: z.string().trim().optional().nullable(),
  idType: z.string().trim().optional().nullable(),
  idNumber: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  email: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  exemptPurchaseOrderNumber: z.string().trim().optional().nullable(),
  exoneratedRegistryCertificate: z.string().trim().optional().nullable(),
  sagRegistryNumber: z.string().trim().optional().nullable(),
  creditLimitCents: z.number().int().nonnegative().default(0),
  creditDays: z.number().int().positive().default(30),
});

export const userRoleSchema = z.enum(["ADMINISTRADOR", "SUPERVISOR", "CAJERO"]);
export const authProviderSchema = z.enum(["LOCAL", "GOOGLE", "MICROSOFT", "OIDC"]);

export const updateGeneralSettingsSchema = z.object({
  userId: z.string().min(1),
  rtn: z.string().trim().min(14, "El RTN debe tener 14 dígitos."),
  legalName: z.string().trim().min(3, "La razón social es obligatoria."),
  tradeName: z.string().trim().min(2, "El nombre comercial es obligatorio."),
  headquartersAddress: z.string().trim().min(5, "La dirección casa matriz es obligatoria."),
  phone: z.string().trim().min(4, "El teléfono es obligatorio."),
  email: z.string().trim().email("Correo electrónico inválido."),
  fiscalMode: z.enum(["CAI_LOCAL", "SAR_ELECTRONIC_739_2026"]),
  emissionModality: z.enum(["AUTOIMPRESOR", "IMPRENTA"]),
  printerName: z.string().trim().optional().nullable(),
  printerRtn: z.string().trim().optional().nullable(),
  printerCertificate: z.string().trim().optional().nullable(),
  consumerFinalThresholdCents: z.number().int().positive(),
  caiWarnPercent: z.number().int().min(1).max(99),
  caiCritPercent: z.number().int().min(1).max(99),
  caiWarnDays: z.number().int().min(1).max(365),
  caiCritDays: z.number().int().min(1).max(365),
  socialCapitalCents: z.number().int().nonnegative(),
  priorLegalReserveCents: z.number().int().nonnegative(),
  openingCashCents: z.number().int().nonnegative(),
  applySolidarityContribution: z.boolean(),
  showQuickPosButton: z.boolean(),
  enableGuidedTours: z.boolean(),
  isDemoMode: z.boolean(),
});

export const updateModuleVisibilitySchema = z.object({
  userId: z.string().min(1),
  hiddenGroups: z.array(z.string()),
  hiddenModules: z.array(z.string()),
  hiddenSections: z.array(z.string()),
});

export const createUserSchema = z.object({
  actorUserId: z.string().min(1),
  name: z.string().trim().min(2, "El nombre completo es obligatorio."),
  email: z.string().trim().email("Correo electrónico inválido."),
  role: userRoleSchema,
  phone: z.string().trim().optional().nullable(),
  jobTitle: z.string().trim().optional().nullable(),
  department: z.string().trim().optional().nullable(),
  authProvider: authProviderSchema.default("LOCAL"),
  externalAuthId: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export const updateUserSchema = z.object({
  actorUserId: z.string().min(1),
  targetUserId: z.string().min(1),
  name: z.string().trim().min(2, "El nombre completo es obligatorio."),
  email: z.string().trim().email("Correo electrónico inválido."),
  role: userRoleSchema,
  phone: z.string().trim().optional().nullable(),
  jobTitle: z.string().trim().optional().nullable(),
  department: z.string().trim().optional().nullable(),
  authProvider: authProviderSchema.default("LOCAL"),
  externalAuthId: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export const toggleUserActiveSchema = z.object({
  actorUserId: z.string().min(1),
  targetUserId: z.string().min(1),
  isActive: z.boolean(),
});

export const journalEntryTypeSchema = z.enum(["DIARIO", "AJUSTE", "APERTURA", "CIERRE"]);

export const journalEntryLineSchema = z.object({
  accountCode: z.string().trim().min(3, "Seleccione una cuenta contable."),
  memo: z.string().trim().optional().nullable(),
  debitCents: z.number().int().nonnegative(),
  creditCents: z.number().int().nonnegative(),
});

export const createJournalEntrySchema = z.object({
  userId: z.string().min(1),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de partida inválida."),
  entryType: journalEntryTypeSchema.default("DIARIO"),
  description: z.string().trim().min(3, "El concepto general de la partida es obligatorio."),
  reference: z.string().trim().optional().nullable(),
  postImmediately: z.boolean().default(true),
  lines: z.array(journalEntryLineSchema).min(2, "Una partida requiere al menos 2 líneas."),
});

export const postJournalEntrySchema = z.object({
  journalEntryId: z.string().min(1),
  userId: z.string().min(1),
});

export const reverseJournalEntrySchema = z.object({
  journalEntryId: z.string().min(1),
  userId: z.string().min(1),
  reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de reversión inválida."),
  reason: z.string().trim().min(3, "Indique el motivo de la reversión."),
});

export const voidJournalEntrySchema = z.object({
  journalEntryId: z.string().min(1),
  userId: z.string().min(1),
  reason: z.string().trim().min(3, "Indique el motivo de anulación."),
});

export const fleetUnitTypeSchema = z.enum(["CABEZAL", "TRAILER", "CAMION", "PICKUP", "CISTERNA"]);
export const fleetFuelTypeSchema = z.enum(["DIESEL", "GASOLINA", "NO_APLICA"]);
export const fleetUnitStatusSchema = z.enum(["ACTIVA", "EN_MANTENIMIENTO", "INACTIVA"]);
export const maintenanceTypeSchema = z.enum([
  "PREVENTIVO",
  "CORRECTIVO",
  "LLANTAS",
  "INSPECCION",
]);
export const maintenanceStatusSchema = z.enum([
  "PROGRAMADO",
  "EN_PROCESO",
  "COMPLETADO",
  "CANCELADO",
]);
export const fleetTripStatusSchema = z.enum(["EN_RUTA", "COMPLETADO", "CANCELADO"]);
export const fleetExpenseCategorySchema = z.enum([
  "COMBUSTIBLE",
  "VIATICOS",
  "PEAJES",
  "SEGURO_PERMISOS",
  "CARGA_DESCARGA",
  "OTRO_OPERATIVO",
]);

export const createFleetUnitSchema = z.object({
  userId: z.string().min(1),
  unitCode: z.string().trim().min(2, "El código de unidad es obligatorio (ej. CAB-002)."),
  plateNumber: z.string().trim().min(4, "La placa es obligatoria."),
  unitType: fleetUnitTypeSchema.default("CABEZAL"),
  brand: z.string().trim().min(2, "La marca es obligatoria."),
  model: z.string().trim().min(1, "El modelo es obligatorio."),
  year: z.number().int().min(1980).max(2040),
  vin: z.string().trim().optional().nullable(),
  assignedDriver: z.string().trim().optional().nullable(),
  fuelType: fleetFuelTypeSchema.default("DIESEL"),
  odometerKm: z.number().int().nonnegative().default(0),
  maintenanceIntervalKm: z.number().int().min(1000).max(200000).default(10000),
  lastMaintenanceKm: z.number().int().nonnegative().default(0),
  lastMaintenanceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  notes: z.string().trim().optional().nullable(),
});

export const updateFleetUnitStatusSchema = z.object({
  fleetUnitId: z.string().min(1),
  userId: z.string().min(1),
  status: fleetUnitStatusSchema,
  odometerKm: z.number().int().nonnegative().optional(),
  assignedDriver: z.string().trim().optional().nullable(),
});

export const createFleetMaintenanceSchema = z.object({
  fleetUnitId: z.string().min(1),
  userId: z.string().min(1),
  maintenanceType: maintenanceTypeSchema,
  status: maintenanceStatusSchema.default("PROGRAMADO"),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha programada inválida."),
  completedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  odometerKm: z.number().int().nonnegative(),
  workshopName: z.string().trim().optional().nullable(),
  invoiceReference: z.string().trim().optional().nullable(),
  partsCostCents: z.number().int().nonnegative().default(0),
  laborCostCents: z.number().int().nonnegative().default(0),
  description: z.string().trim().min(3, "Describa el trabajo de mantenimiento."),
  notes: z.string().trim().optional().nullable(),
});

export const updateFleetMaintenanceStatusSchema = z.object({
  maintenanceId: z.string().min(1),
  userId: z.string().min(1),
  status: maintenanceStatusSchema,
  completedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  odometerKm: z.number().int().nonnegative().optional(),
  partsCostCents: z.number().int().nonnegative().optional(),
  laborCostCents: z.number().int().nonnegative().optional(),
  invoiceReference: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export const createFleetTripSchema = z.object({
  fleetUnitId: z.string().min(1),
  userId: z.string().min(1),
  driverName: z.string().trim().min(2, "Indique el nombre del motorista."),
  origin: z.string().trim().min(2, "Indique el punto de origen."),
  destination: z.string().trim().min(2, "Indique el destino."),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de salida inválida."),
  returnDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  status: fleetTripStatusSchema.default("COMPLETADO"),
  startOdometerKm: z.number().int().nonnegative(),
  endOdometerKm: z.number().int().nonnegative(),
  cargoDescription: z.string().trim().optional().nullable(),
  fuelGallonsMilli: z.number().int().nonnegative().default(0),
  fuelCostCents: z.number().int().nonnegative().default(0),
  perDiemCents: z.number().int().nonnegative().default(0),
  tollsCents: z.number().int().nonnegative().default(0),
  otherExpensesCents: z.number().int().nonnegative().default(0),
  freightRevenueCents: z.number().int().nonnegative().default(0),
  notes: z.string().trim().optional().nullable(),
});

export const recordFleetExpenseSchema = z.object({
  fleetUnitId: z.string().min(1),
  fleetTripId: z.string().optional().nullable(),
  userId: z.string().min(1),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha del gasto inválida."),
  category: fleetExpenseCategorySchema,
  driverName: z.string().trim().optional().nullable(),
  reference: z.string().trim().optional().nullable(),
  description: z.string().trim().min(3, "Describa el viático o gasto operativo."),
  amountCents: z.number().int().positive("El monto debe ser mayor que cero."),
  fuelGallonsMilli: z.number().int().nonnegative().default(0),
  notes: z.string().trim().optional().nullable(),
});

export const assignProductBarcodeSchema = z.object({
  productId: z.string().min(1),
  userId: z.string().min(1),
  barcode: z.string().trim().min(4, "Código de barras inválido.").max(64),
});
