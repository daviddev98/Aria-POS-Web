"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import {
  createFixedAssetUseCase,
  disposeFixedAssetUseCase,
  updateAccountingConfigUseCase,
} from "@/application/use-cases/accounting";
import {
  createBankAccountUseCase,
  recordBankTransactionUseCase,
  saveBankReconciliationUseCase,
  toggleBankAccountActiveUseCase,
  toggleBankTransactionReconciledUseCase,
  transferBetweenBankAccountsUseCase,
  voidBankTransactionUseCase,
} from "@/application/use-cases/banking";
import {
  createUserUseCase,
  toggleUserActiveUseCase,
  updateGeneralSettingsUseCase,
  updateModuleVisibilityUseCase,
  updateUserUseCase,
} from "@/application/use-cases/settings";
import {
  createJournalEntryUseCase,
  postJournalEntryUseCase,
  reverseJournalEntryUseCase,
  voidJournalEntryUseCase,
} from "@/application/use-cases/journal-entries";
import {
  createFleetMaintenanceUseCase,
  createFleetTripUseCase,
  createFleetUnitUseCase,
  recordFleetExpenseUseCase,
  updateFleetMaintenanceStatusUseCase,
  updateFleetUnitStatusUseCase,
} from "@/application/use-cases/fleet";
import { cancelInvoiceUseCase } from "@/application/use-cases/cancel-invoice";
import { emitInvoiceUseCase } from "@/application/use-cases/emit-invoice";
import { emitCreditNoteUseCase, emitDebitNoteUseCase } from "@/application/use-cases/emit-notes";
import {
  assignProductBarcodeUseCase,
  closeCashSessionUseCase,
  createCaiAuthorizationUseCase,
  createCustomerUseCase,
  createPayableUseCase,
  createPurchaseUseCase,
  openCashSessionUseCase,
  recordCashMovementUseCase,
  recordPayablePaymentUseCase,
  recordReceivablePaymentUseCase,
  toggleCaiAuthorizationActiveUseCase,
  updateFiscalConfigUseCase,
} from "@/application/use-cases/operations";
import { EmitInvoiceDto } from "@/application/dto/schemas";
import { DomainError, ValidationIssue } from "@/domain/sar/errors";
import { verifyDatabaseAuditChain } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";
import { SarElectronicInvoiceAdapter } from "@/infrastructure/fiscal/sar-electronic-invoice-adapter";
import { buildElectronicDraftForInvoiceUseCase } from "@/application/use-cases/reports";

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      code?: string;
      issues?: readonly ValidationIssue[];
    };

function handleActionError(err: unknown): ActionResult<never> {
  if (err instanceof DomainError) {
    return {
      ok: false,
      error: err.message,
      code: err.code,
      issues:
        err.issues ??
        (err.field ? [{ field: err.field, code: err.code, message: err.message }] : undefined),
    };
  }
  if (err instanceof ZodError) {
    const issues: ValidationIssue[] = err.issues.map((issue) => ({
      field: issue.path.join(".") || "form",
      code: "VALIDATION_ERROR",
      message: issue.message,
    }));
    return {
      ok: false,
      error: issues[0]?.message ?? "Datos de entrada inválidos.",
      code: "VALIDATION_ERROR",
      issues,
    };
  }
  const message = err instanceof Error ? err.message : "Error inesperado en el servidor.";
  return { ok: false, error: message };
}

function revalidateAll() {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/pos");
  revalidatePath("/facturas");
  revalidatePath("/cai");
  revalidatePath("/caja");
  revalidatePath("/cuentas-por-cobrar");
  revalidatePath("/cuentas-por-pagar");
  revalidatePath("/bancos");
  revalidatePath("/partidas");
  revalidatePath("/libros-contables");
  revalidatePath("/activos-fijos");
  revalidatePath("/estados-financieros");
  revalidatePath("/inventario");
  revalidatePath("/compras");
  revalidatePath("/transporte");
  revalidatePath("/reportes");
  revalidatePath("/auditoria");
  revalidatePath("/acuerdo-739-2026");
  revalidatePath("/configuracion");
}

export async function emitInvoiceAction(
  input: EmitInvoiceDto,
): Promise<ActionResult<{ id: string; documentNumber: string; totalCents: number; changeCents: number }>> {
  try {
    const invoice = await emitInvoiceUseCase(input);
    revalidateAll();
    return {
      ok: true,
      data: {
        id: invoice.id,
        documentNumber: invoice.documentNumber,
        totalCents: invoice.totalCents,
        changeCents: invoice.changeCents,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function cancelInvoiceAction(input: {
  invoiceId: string;
  userId: string;
  reason: string;
}): Promise<ActionResult<{ id: string; documentNumber: string }>> {
  try {
    const updated = await cancelInvoiceUseCase(input);
    revalidateAll();
    revalidatePath(`/facturas/${input.invoiceId}`);
    return {
      ok: true,
      data: { id: updated.id, documentNumber: updated.documentNumber },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function emitCreditNoteAction(input: {
  originInvoiceId: string;
  userId: string;
  reason: string;
  receiverName?: string | null;
  receiverId?: string | null;
  restockInventory: boolean;
  lines: Array<{
    productId?: string | null;
    description: string;
    quantity: number | string;
    unitPriceCents: number;
    taxTreatment: "GRAVADO_15" | "GRAVADO_18" | "EXENTO" | "EXONERADO" | "TASA_CERO";
    priceIncludesIsv: boolean;
  }>;
}): Promise<ActionResult<{ id: string; documentNumber: string; totalCents: number }>> {
  try {
    const note = await emitCreditNoteUseCase(input);
    revalidateAll();
    revalidatePath(`/facturas/${input.originInvoiceId}`);
    return {
      ok: true,
      data: { id: note.id, documentNumber: note.documentNumber, totalCents: note.totalCents },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function emitDebitNoteAction(input: {
  originInvoiceId: string;
  userId: string;
  reason: string;
  lines: Array<{
    productId?: string | null;
    description: string;
    quantity: number | string;
    unitPriceCents: number;
    taxTreatment: "GRAVADO_15" | "GRAVADO_18" | "EXENTO" | "EXONERADO" | "TASA_CERO";
    priceIncludesIsv: boolean;
  }>;
}): Promise<ActionResult<{ id: string; documentNumber: string; totalCents: number }>> {
  try {
    const note = await emitDebitNoteUseCase(input);
    revalidateAll();
    revalidatePath(`/facturas/${input.originInvoiceId}`);
    return {
      ok: true,
      data: { id: note.id, documentNumber: note.documentNumber, totalCents: note.totalCents },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createCaiAuthorizationAction(input: {
  userId: string;
  emissionPointId: string;
  documentTypeCode: string;
  cai: string;
  rangeStart: number;
  rangeEnd: number;
  expirationDate: string;
  activateImmediately: boolean;
}): Promise<ActionResult<{ id: string; cai: string }>> {
  try {
    const created = await createCaiAuthorizationUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: created.id, cai: created.cai } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function toggleCaiAuthorizationAction(input: {
  caiId: string;
  userId: string;
  activate: boolean;
}): Promise<ActionResult<{ id: string; isActive: boolean }>> {
  try {
    const updated = await toggleCaiAuthorizationActiveUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id, isActive: updated.isActive } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function openCashSessionAction(input: {
  userId: string;
  emissionPointId: string;
  openingFundCents: number;
  notes?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await openCashSessionUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: session.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function recordCashMovementAction(input: {
  cashSessionId: string;
  userId: string;
  type: "INGRESO" | "RETIRO";
  amountCents: number;
  reason: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const mov = await recordCashMovementUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: mov.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function closeCashSessionAction(input: {
  cashSessionId: string;
  userId: string;
  denominations: Array<{ denominationCents: number; quantity: number }>;
  notes?: string | null;
}): Promise<
  ActionResult<{
    id: string;
    expectedCashCents: number | null;
    countedCashCents: number | null;
    differenceCents: number | null;
    closeStatus: string | null;
  }>
> {
  try {
    const closed = await closeCashSessionUseCase(input);
    revalidateAll();
    return {
      ok: true,
      data: {
        id: closed.id,
        expectedCashCents: closed.expectedCashCents,
        countedCashCents: closed.countedCashCents,
        differenceCents: closed.differenceCents,
        closeStatus: closed.closeStatus,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function recordReceivablePaymentAction(input: {
  receivableId: string;
  userId: string;
  cashSessionId?: string | null;
  bankAccountId?: string | null;
  amountCents: number;
  method: "EFECTIVO" | "TARJETA" | "TRANSFERENCIA";
  reference?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const payment = await recordReceivablePaymentUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: payment.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createPurchaseAction(input: {
  userId: string;
  supplierRtn: string;
  supplierName: string;
  documentClass: "FA" | "OC";
  cai?: string | null;
  documentNumber: string;
  issueDate: string;
  accountingDate: string;
  oceNumber?: string | null;
  resolutionNumber?: string | null;
  exemptAmountCents: number;
  exoneratedAmountCents: number;
  taxableBase15Cents: number;
  taxableBase18Cents: number;
  costAmountCents: number;
  expenseAmountCents: number;
  nonDeductibleAmountCents: number;
  notes?: string | null;
  isCreditPurchase?: boolean;
  dueDate?: string | null;
  installmentCount?: number;
  installmentFrequency?: "MENSUAL" | "QUINCENAL" | "SEMANAL";
}): Promise<ActionResult<{ id: string; totalCents: number }>> {
  try {
    const purchase = await createPurchaseUseCase({
      ...input,
      isCreditPurchase: input.isCreditPurchase ?? false,
      installmentCount: input.installmentCount ?? 1,
      installmentFrequency: input.installmentFrequency ?? "MENSUAL",
    });
    revalidateAll();
    return { ok: true, data: { id: purchase.id, totalCents: purchase.totalCents } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createPayableAction(input: {
  userId: string;
  supplierId?: string | null;
  supplierRtn?: string | null;
  supplierName?: string | null;
  supplierPhone?: string | null;
  purchaseId?: string | null;
  payableType?: "CORRIENTE" | "CREDITO";
  documentReference: string;
  description?: string | null;
  originalAmountCents: number;
  installmentCount?: number;
  installmentFrequency?: "MENSUAL" | "QUINCENAL" | "SEMANAL" | null;
  interestRateBps?: number;
  issueDate: string;
  dueDate: string;
  notes?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const payable = await createPayableUseCase({
      ...input,
      payableType: input.payableType ?? "CORRIENTE",
      installmentCount: input.installmentCount ?? 1,
      interestRateBps: input.interestRateBps ?? 0,
    });
    revalidateAll();
    return { ok: true, data: { id: payable.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function recordPayablePaymentAction(input: {
  payableId: string;
  userId: string;
  cashSessionId?: string | null;
  bankAccountId?: string | null;
  amountCents: number;
  method: "EFECTIVO" | "TRANSFERENCIA" | "CHEQUE" | "TARJETA";
  reference?: string | null;
  notes?: string | null;
  deductFromCashSession: boolean;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const payment = await recordPayablePaymentUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: payment.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createFixedAssetAction(input: {
  userId: string;
  assetCode: string;
  name: string;
  category:
    | "TERRENO"
    | "EDIFICIO"
    | "MAQUINARIA"
    | "MOBILIARIO"
    | "VEHICULO"
    | "COMPUTO"
    | "HERRAMIENTAS";
  location?: string | null;
  serialNumber?: string | null;
  supplierName?: string | null;
  invoiceReference?: string | null;
  acquisitionDate: string;
  acquisitionCostCents: number;
  residualValueCents?: number;
  usefulLifeYears?: number;
  notes?: string | null;
}): Promise<ActionResult<{ id: string; assetCode: string }>> {
  try {
    const asset = await createFixedAssetUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: asset.id, assetCode: asset.assetCode } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function disposeFixedAssetAction(input: {
  assetId: string;
  userId: string;
  disposalDate: string;
  disposalReason: string;
  disposalAmountCents: number;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const asset = await disposeFixedAssetUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: asset.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function updateAccountingConfigAction(input: {
  userId: string;
  socialCapitalCents: number;
  priorLegalReserveCents: number;
  openingCashCents: number;
  applySolidarityContribution: boolean;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const updated = await updateAccountingConfigUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createBankAccountAction(input: {
  userId: string;
  accountCode: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  accountType: "CHEQUES" | "AHORRO" | "PLANILLA";
  openingBalanceCents: number;
  openingDate: string;
  isDefault: boolean;
  notes?: string | null;
}): Promise<ActionResult<{ id: string; accountCode: string }>> {
  try {
    const account = await createBankAccountUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: account.id, accountCode: account.accountCode } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function toggleBankAccountActiveAction(input: {
  bankAccountId: string;
  userId: string;
  isActive: boolean;
}): Promise<ActionResult<{ id: string; isActive: boolean }>> {
  try {
    const updated = await toggleBankAccountActiveUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id, isActive: updated.isActive } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function recordBankTransactionAction(input: {
  bankAccountId: string;
  userId: string;
  transactionDate: string;
  direction: "INGRESO" | "EGRESO";
  category:
    | "DEPOSITO_CAJA"
    | "COBRO_CLIENTE"
    | "LIQUIDACION_POS"
    | "TRANSFERENCIA_ENTRADA"
    | "INTERES_BANCARIO"
    | "OTRO_INGRESO"
    | "PAGO_PROVEEDOR"
    | "PAGO_IMPUESTOS_SAR"
    | "PAGO_PLANILLA"
    | "GASTO_OPERATIVO"
    | "COMISION_BANCARIA"
    | "RETIRO_A_CAJA"
    | "TRANSFERENCIA_SALIDA"
    | "OTRO_EGRESO";
  paymentInstrument:
    | "DEPOSITO"
    | "TRANSFERENCIA"
    | "CHEQUE"
    | "TARJETA_POS"
    | "NOTA_DEBITO_BANCARIA"
    | "NOTA_CREDITO_BANCARIA";
  reference?: string | null;
  counterparty?: string | null;
  description: string;
  amountCents: number;
  isReconciled: boolean;
  syncCashSessionId?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const created = await recordBankTransactionUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function transferBetweenBankAccountsAction(input: {
  fromBankAccountId: string;
  toBankAccountId: string;
  userId: string;
  transactionDate: string;
  amountCents: number;
  reference?: string | null;
  description: string;
  isReconciled: boolean;
}): Promise<ActionResult<{ transferGroupId: string }>> {
  try {
    const result = await transferBetweenBankAccountsUseCase(input);
    revalidateAll();
    return { ok: true, data: { transferGroupId: result.transferGroupId } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function toggleBankTransactionReconciledAction(input: {
  transactionId: string;
  userId: string;
  isReconciled: boolean;
  reconciledDate?: string | null;
}): Promise<ActionResult<{ id: string; isReconciled: boolean }>> {
  try {
    const updated = await toggleBankTransactionReconciledUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id, isReconciled: updated.isReconciled } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function voidBankTransactionAction(input: {
  transactionId: string;
  userId: string;
  reason: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const res = await voidBankTransactionUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: res.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function saveBankReconciliationAction(input: {
  bankAccountId: string;
  userId: string;
  cutoffDate: string;
  statementBalanceCents: number;
  notes?: string | null;
}): Promise<ActionResult<{ id: string; status: string; differenceCents: number }>> {
  try {
    const { saved } = await saveBankReconciliationUseCase(input);
    revalidateAll();
    return {
      ok: true,
      data: { id: saved.id, status: saved.status, differenceCents: saved.differenceCents },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function updateGeneralSettingsAction(input: {
  userId: string;
  rtn: string;
  legalName: string;
  tradeName: string;
  headquartersAddress: string;
  phone: string;
  email: string;
  fiscalMode: "CAI_LOCAL" | "SAR_ELECTRONIC_739_2026";
  emissionModality: "AUTOIMPRESOR" | "IMPRENTA";
  printerName?: string | null;
  printerRtn?: string | null;
  printerCertificate?: string | null;
  consumerFinalThresholdCents: number;
  caiWarnPercent: number;
  caiCritPercent: number;
  caiWarnDays: number;
  caiCritDays: number;
  socialCapitalCents: number;
  priorLegalReserveCents: number;
  openingCashCents: number;
  applySolidarityContribution: boolean;
  showQuickPosButton: boolean;
  enableGuidedTours: boolean;
  isDemoMode: boolean;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const updated = await updateGeneralSettingsUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function updateModuleVisibilityAction(input: {
  userId: string;
  hiddenGroups: string[];
  hiddenModules: string[];
  hiddenSections: string[];
}): Promise<ActionResult<{ hiddenCount: number }>> {
  try {
    const { config } = await updateModuleVisibilityUseCase(input);
    revalidateAll();
    return {
      ok: true,
      data: {
        hiddenCount:
          config.hiddenGroups.length + config.hiddenModules.length + config.hiddenSections.length,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createUserAction(input: {
  actorUserId: string;
  name: string;
  email: string;
  role: "ADMINISTRADOR" | "SUPERVISOR" | "CAJERO";
  phone?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  authProvider: "LOCAL" | "GOOGLE" | "MICROSOFT" | "OIDC";
  externalAuthId?: string | null;
  notes?: string | null;
}): Promise<ActionResult<{ id: string; email: string }>> {
  try {
    const created = await createUserUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: created.id, email: created.email } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function updateUserAction(input: {
  actorUserId: string;
  targetUserId: string;
  name: string;
  email: string;
  role: "ADMINISTRADOR" | "SUPERVISOR" | "CAJERO";
  phone?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  authProvider: "LOCAL" | "GOOGLE" | "MICROSOFT" | "OIDC";
  externalAuthId?: string | null;
  notes?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const updated = await updateUserUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function toggleUserActiveAction(input: {
  actorUserId: string;
  targetUserId: string;
  isActive: boolean;
}): Promise<ActionResult<{ id: string; isActive: boolean }>> {
  try {
    const updated = await toggleUserActiveUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id, isActive: updated.isActive } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createJournalEntryAction(input: {
  userId: string;
  entryDate: string;
  entryType: "DIARIO" | "AJUSTE" | "APERTURA" | "CIERRE";
  description: string;
  reference?: string | null;
  postImmediately: boolean;
  lines: Array<{
    accountCode: string;
    memo?: string | null;
    debitCents: number;
    creditCents: number;
  }>;
}): Promise<ActionResult<{ id: string; entryNumber: string; status: string }>> {
  try {
    const created = await createJournalEntryUseCase(input);
    revalidateAll();
    return {
      ok: true,
      data: { id: created.id, entryNumber: created.entryNumber, status: created.status },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function postJournalEntryAction(input: {
  journalEntryId: string;
  userId: string;
}): Promise<ActionResult<{ id: string; entryNumber: string }>> {
  try {
    const updated = await postJournalEntryUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id, entryNumber: updated.entryNumber } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function reverseJournalEntryAction(input: {
  journalEntryId: string;
  userId: string;
  reversalDate: string;
  reason: string;
}): Promise<ActionResult<{ id: string; entryNumber: string }>> {
  try {
    const created = await reverseJournalEntryUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: created.id, entryNumber: created.entryNumber } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function voidJournalEntryAction(input: {
  journalEntryId: string;
  userId: string;
  reason: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const updated = await voidJournalEntryUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createFleetUnitAction(input: {
  userId: string;
  unitCode: string;
  plateNumber: string;
  unitType: "CABEZAL" | "TRAILER" | "CAMION" | "PICKUP" | "CISTERNA";
  brand: string;
  model: string;
  year: number;
  vin?: string | null;
  assignedDriver?: string | null;
  fuelType: "DIESEL" | "GASOLINA" | "NO_APLICA";
  odometerKm: number;
  maintenanceIntervalKm: number;
  lastMaintenanceKm: number;
  lastMaintenanceDate?: string | null;
  notes?: string | null;
}): Promise<ActionResult<{ id: string; unitCode: string }>> {
  try {
    const unit = await createFleetUnitUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: unit.id, unitCode: unit.unitCode } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function updateFleetUnitStatusAction(input: {
  fleetUnitId: string;
  userId: string;
  status: "ACTIVA" | "EN_MANTENIMIENTO" | "INACTIVA";
  odometerKm?: number;
  assignedDriver?: string | null;
}): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const updated = await updateFleetUnitStatusUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id, status: updated.status } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createFleetMaintenanceAction(input: {
  fleetUnitId: string;
  userId: string;
  maintenanceType: "PREVENTIVO" | "CORRECTIVO" | "LLANTAS" | "INSPECCION";
  status: "PROGRAMADO" | "EN_PROCESO" | "COMPLETADO" | "CANCELADO";
  scheduledDate: string;
  completedDate?: string | null;
  odometerKm: number;
  workshopName?: string | null;
  invoiceReference?: string | null;
  partsCostCents: number;
  laborCostCents: number;
  description: string;
  notes?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const maint = await createFleetMaintenanceUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: maint.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function updateFleetMaintenanceStatusAction(input: {
  maintenanceId: string;
  userId: string;
  status: "PROGRAMADO" | "EN_PROCESO" | "COMPLETADO" | "CANCELADO";
  completedDate?: string | null;
  odometerKm?: number;
  partsCostCents?: number;
  laborCostCents?: number;
  invoiceReference?: string | null;
  notes?: string | null;
}): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const updated = await updateFleetMaintenanceStatusUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id, status: updated.status } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createFleetTripAction(input: {
  fleetUnitId: string;
  userId: string;
  driverName: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string | null;
  status: "EN_RUTA" | "COMPLETADO" | "CANCELADO";
  startOdometerKm: number;
  endOdometerKm: number;
  cargoDescription?: string | null;
  fuelGallonsMilli: number;
  fuelCostCents: number;
  perDiemCents: number;
  tollsCents: number;
  otherExpensesCents: number;
  freightRevenueCents: number;
  notes?: string | null;
}): Promise<ActionResult<{ id: string; tripCode: string }>> {
  try {
    const trip = await createFleetTripUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: trip.id, tripCode: trip.tripCode } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function recordFleetExpenseAction(input: {
  fleetUnitId: string;
  fleetTripId?: string | null;
  userId: string;
  expenseDate: string;
  category:
    | "COMBUSTIBLE"
    | "VIATICOS"
    | "PEAJES"
    | "SEGURO_PERMISOS"
    | "CARGA_DESCARGA"
    | "OTRO_OPERATIVO";
  driverName?: string | null;
  reference?: string | null;
  description: string;
  amountCents: number;
  fuelGallonsMilli: number;
  notes?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const exp = await recordFleetExpenseUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: exp.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function assignProductBarcodeAction(input: {
  productId: string;
  userId: string;
  barcode: string;
}): Promise<ActionResult<{ id: string; barcode: string | null }>> {
  try {
    const updated = await assignProductBarcodeUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id, barcode: updated.barcode } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function updateFiscalConfigAction(input: {
  userId: string;
  fiscalMode: "CAI_LOCAL" | "SAR_ELECTRONIC_739_2026";
  consumerFinalThresholdCents: number;
  caiWarnPercent: number;
  caiCritPercent: number;
  caiWarnDays: number;
  caiCritDays: number;
  emissionModality: "AUTOIMPRESOR" | "IMPRENTA";
  printerName?: string | null;
  printerRtn?: string | null;
  printerCertificate?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const updated = await updateFiscalConfigUseCase(input);
    revalidateAll();
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function createCustomerAction(input: {
  customerType: "CONSUMIDOR_FINAL" | "OBLIGADO_TRIBUTARIO" | "EXONERADO";
  name: string;
  rtn?: string | null;
  idType?: string | null;
  idNumber?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  exemptPurchaseOrderNumber?: string | null;
  exoneratedRegistryCertificate?: string | null;
  sagRegistryNumber?: string | null;
  creditLimitCents: number;
  creditDays: number;
}): Promise<
  ActionResult<{
    id: string;
    name: string;
    customerType: string;
    rtn: string | null;
    idType: string | null;
    idNumber: string | null;
    exemptPurchaseOrderNumber: string | null;
    exoneratedRegistryCertificate: string | null;
    sagRegistryNumber: string | null;
    creditDays: number;
  }>
> {
  try {
    const created = await createCustomerUseCase(input);
    revalidateAll();
    return {
      ok: true,
      data: {
        id: created.id,
        name: created.name,
        customerType: created.customerType,
        rtn: created.rtn,
        idType: created.idType,
        idNumber: created.idNumber,
        exemptPurchaseOrderNumber: created.exemptPurchaseOrderNumber,
        exoneratedRegistryCertificate: created.exoneratedRegistryCertificate,
        sagRegistryNumber: created.sagRegistryNumber,
        creditDays: created.creditDays,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function verifyAuditChainAction(): Promise<
  ActionResult<{ valid: boolean; checkedCount: number; brokenAtSequence?: number; reason?: string }>
> {
  try {
    const result = await verifyDatabaseAuditChain(prisma);
    return { ok: true, data: result };
  } catch (err) {
    return handleActionError(err);
  }
}

export async function testElectronicAdapterAction(): Promise<
  ActionResult<{ mode: string; expectedPendingMessage: string }>
> {
  const adapter = new SarElectronicInvoiceAdapter();
  try {
    await adapter.issue({
      documentTypeCode: "01",
      emissionPointId: "demo",
      company: {
        rtn: "08019026123456",
        legalName: "Demo",
        tradeName: "Demo",
        headquartersAddress: "Tegucigalpa",
        establishmentCode: "000",
        establishmentAddress: "Tegucigalpa",
        emissionPointCode: "001",
        phone: "2234-5678",
        email: "demo@example.hn",
        emissionModality: "AUTOIMPRESOR",
      },
      customer: { customerType: "CONSUMIDOR_FINAL", name: "CONSUMIDOR FINAL" },
      lines: [],
      totals: {
        grossAmountCents: 0,
        discountsAndRebatesCents: 0,
        subtotalCents: 0,
        exoneratedAmountCents: 0,
        exemptAmountCents: 0,
        zeroRateAmountCents: 0,
        taxableBase15Cents: 0,
        taxableBase18Cents: 0,
        isv15Cents: 0,
        isv18Cents: 0,
        totalTaxCents: 0,
        totalCents: 0,
      },
      amountInWords: "CERO LEMPIRAS CON 00/100",
      currency: "HNL",
      hasElectronicPayment: false,
    });
    return { ok: true, data: { mode: adapter.mode, expectedPendingMessage: "" } };
  } catch (err) {
    if (err instanceof DomainError) {
      return {
        ok: true,
        data: { mode: adapter.mode, expectedPendingMessage: err.message },
      };
    }
    return handleActionError(err);
  }
}

export async function getElectronicDraftJsonAction(
  invoiceId: string,
): Promise<ActionResult<string>> {
  try {
    const draft = await buildElectronicDraftForInvoiceUseCase(invoiceId);
    if (!draft) {
      return { ok: false, error: "Factura no encontrada." };
    }
    return { ok: true, data: JSON.stringify(draft, null, 2) };
  } catch (err) {
    return handleActionError(err);
  }
}
