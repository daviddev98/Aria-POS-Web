import { z } from "zod";
import { Clock, SystemClock } from "@/application/ports/clock";
import {
  createFixedAssetSchema,
  disposeFixedAssetSchema,
  updateAccountingConfigSchema,
} from "@/application/dto/schemas";
import {
  buildBalanceSheet,
  buildIncomeStatement,
  buildTrialBalance,
  exportFinancialStatementsCsv,
} from "@/domain/accounting/financial-statements";
import {
  calculateDefaultResidualCents,
  calculatePeriodDepreciationExpenseCents,
  evaluateFixedAsset,
  exportFixedAssetsCsv,
  FIXED_ASSET_CATEGORIES,
  FixedAssetCategoryCode,
  FixedAssetInput,
} from "@/domain/accounting/fixed-assets";
import { diffCalendarDays, formatHondurasDate, formatIsoCalendarDate } from "@/domain/sar/dates";
import { DomainError } from "@/domain/sar/errors";
import { addMoney, bigIntToSafeCents, roundDivHalfUp, subtractMoney, sumMoney } from "@/domain/sar/money";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

export async function createFixedAssetUseCase(
  rawInput: z.infer<typeof createFixedAssetSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createFixedAssetSchema.parse(rawInput);
  const policy = FIXED_ASSET_CATEGORIES[input.category];
  const usefulLifeYears = policy.depreciable
    ? (input.usefulLifeYears && input.usefulLifeYears > 0
        ? input.usefulLifeYears
        : policy.defaultUsefulLifeYears)
    : 0;

  const residualValueCents =
    input.residualValueCents !== undefined
      ? input.residualValueCents
      : calculateDefaultResidualCents(input.acquisitionCostCents, input.category);

  if (residualValueCents > input.acquisitionCostCents) {
    throw new DomainError(
      "INVALID_ASSET_PARAMETERS",
      "El valor residual no puede ser mayor que el costo de adquisición.",
      { field: "residualValueCents" },
    );
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.fixedAsset.findUnique({
      where: { assetCode: input.assetCode.toUpperCase() },
    });
    if (existing) {
      throw new DomainError(
        "INVALID_ASSET_PARAMETERS",
        `Ya existe un activo fijo con el código "${input.assetCode.toUpperCase()}".`,
        { field: "assetCode" },
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const created = await tx.fixedAsset.create({
      data: {
        assetCode: input.assetCode.toUpperCase(),
        name: input.name,
        category: input.category,
        location: input.location ?? null,
        serialNumber: input.serialNumber ?? null,
        supplierName: input.supplierName ?? null,
        invoiceReference: input.invoiceReference ?? null,
        acquisitionDate: input.acquisitionDate,
        acquisitionCostCents: input.acquisitionCostCents,
        residualValueCents,
        usefulLifeYears,
        depreciationMethod: "LINEA_RECTA",
        status: "ACTIVO",
        notes: input.notes ?? null,
        userId: input.userId,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "FIXED_ASSET_CREATED",
      entityType: "FixedAsset",
      entityId: created.id,
      payload: {
        assetCode: created.assetCode,
        name: created.name,
        category: created.category,
        acquisitionCostCents: created.acquisitionCostCents,
        residualValueCents: created.residualValueCents,
        usefulLifeYears: created.usefulLifeYears,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function disposeFixedAssetUseCase(
  rawInput: z.infer<typeof disposeFixedAssetSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = disposeFixedAssetSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const asset = await tx.fixedAsset.findUnique({ where: { id: input.assetId } });
    if (!asset) {
      throw new DomainError("VALIDATION_ERROR", "Activo fijo no encontrado.");
    }
    if (asset.status === "DADO_DE_BAJA") {
      throw new DomainError("ASSET_ALREADY_DISPOSED", "Este activo ya fue dado de baja.");
    }
    if (input.disposalDate < asset.acquisitionDate) {
      throw new DomainError(
        "INVALID_ASSET_PARAMETERS",
        "La fecha de baja no puede ser anterior a la fecha de adquisición.",
        { field: "disposalDate" },
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const updated = await tx.fixedAsset.update({
      where: { id: asset.id },
      data: {
        status: "DADO_DE_BAJA",
        disposalDate: input.disposalDate,
        disposalReason: input.disposalReason,
        disposalAmountCents: input.disposalAmountCents,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "FIXED_ASSET_DISPOSED",
      entityType: "FixedAsset",
      entityId: updated.id,
      payload: {
        assetCode: updated.assetCode,
        disposalDate: updated.disposalDate,
        disposalReason: updated.disposalReason,
        disposalAmountCents: updated.disposalAmountCents,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function updateAccountingConfigUseCase(
  rawInput: z.infer<typeof updateAccountingConfigSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = updateAccountingConfigSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const company = await tx.company.findFirstOrThrow();
    const actor = await tx.user.findUnique({ where: { id: input.userId } });

    const updated = await tx.company.update({
      where: { id: company.id },
      data: {
        socialCapitalCents: input.socialCapitalCents,
        priorLegalReserveCents: input.priorLegalReserveCents,
        openingCashCents: input.openingCashCents,
        applySolidarityContribution: input.applySolidarityContribution,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "ACCOUNTING_CONFIG_UPDATED",
      entityType: "Company",
      entityId: updated.id,
      payload: {
        socialCapitalCents: updated.socialCapitalCents,
        priorLegalReserveCents: updated.priorLegalReserveCents,
        openingCashCents: updated.openingCashCents,
        applySolidarityContribution: updated.applySolidarityContribution,
      },
      createdAt: clock.now(),
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export type FinancialStatementScope = "MONTH" | "YEAR";

export async function getFinancialStatementsUseCase(input: {
  year: number;
  month: number;
  scope: FinancialStatementScope;
}) {
  const { year, month, scope } = input;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const asOfDateIso = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const periodStartIso =
    scope === "YEAR"
      ? `${year}-01-01`
      : `${year}-${String(month).padStart(2, "0")}-01`;
  const periodLabel =
    scope === "YEAR"
      ? `Ejercicio ${year} (al ${formatHondurasDate(asOfDateIso)})`
      : `${MONTH_NAMES[month - 1] ?? String(month)} ${year}`;

  const [
    company,
    periodInvoices,
    periodCreditNotes,
    periodDebitNotes,
    periodPurchases,
    allInvoicesUpToCutoff,
    allCreditNotesUpToCutoff,
    allDebitNotesUpToCutoff,
    allPurchasesUpToCutoff,
    products,
    receivables,
    payables,
    payablePayments,
    receivablePayments,
    cashMovements,
    fixedAssets,
  ] = await Promise.all([
    prisma.company.findFirstOrThrow(),
    prisma.invoice.findMany({
      where: {
        status: "EMITIDA",
        issueDateHonduras: { gte: periodStartIso, lte: asOfDateIso },
      },
    }),
    prisma.creditNote.findMany({
      where: {
        status: "EMITIDA",
        issueDateHonduras: { gte: periodStartIso, lte: asOfDateIso },
      },
    }),
    prisma.debitNote.findMany({
      where: {
        status: "EMITIDA",
        issueDateHonduras: { gte: periodStartIso, lte: asOfDateIso },
      },
    }),
    prisma.purchase.findMany({
      where: {
        accountingDate: { gte: periodStartIso, lte: asOfDateIso },
      },
    }),
    prisma.invoice.findMany({
      where: { status: "EMITIDA", issueDateHonduras: { lte: asOfDateIso } },
      include: { payments: true },
    }),
    prisma.creditNote.findMany({
      where: { status: "EMITIDA", issueDateHonduras: { lte: asOfDateIso } },
    }),
    prisma.debitNote.findMany({
      where: { status: "EMITIDA", issueDateHonduras: { lte: asOfDateIso } },
    }),
    prisma.purchase.findMany({
      where: { accountingDate: { lte: asOfDateIso } },
    }),
    prisma.product.findMany({ where: { isActive: true } }),
    prisma.receivable.findMany(),
    prisma.payable.findMany({
      include: { installments: { orderBy: { installmentNumber: "asc" } } },
    }),
    prisma.payablePayment.findMany(),
    prisma.receivablePayment.findMany(),
    prisma.cashMovement.findMany(),
    prisma.fixedAsset.findMany({ orderBy: { assetCode: "asc" } }),
  ]);

  // 1. Activos fijos y gasto de depreciación del período
  const assetInputs: FixedAssetInput[] = fixedAssets.map((fa) => ({
    id: fa.id,
    assetCode: fa.assetCode,
    name: fa.name,
    category: fa.category as FixedAssetCategoryCode,
    acquisitionDate: fa.acquisitionDate,
    acquisitionCostCents: fa.acquisitionCostCents,
    residualValueCents: fa.residualValueCents,
    usefulLifeYears: fa.usefulLifeYears,
    status: fa.status === "DADO_DE_BAJA" ? "DADO_DE_BAJA" : "ACTIVO",
    disposalDate: fa.disposalDate,
    disposalAmountCents: fa.disposalAmountCents,
  }));

  let fixedAssetsGrossCents = 0;
  let accumulatedDepreciationCents = 0;
  let periodDepreciationExpenseCents = 0;

  for (const fa of assetInputs) {
    periodDepreciationExpenseCents = addMoney(
      periodDepreciationExpenseCents,
      calculatePeriodDepreciationExpenseCents(fa, periodStartIso, asOfDateIso),
    );
    if (fa.acquisitionDate > asOfDateIso) continue;
    const evaluated = evaluateFixedAsset(fa, asOfDateIso);
    if (evaluated.effectiveStatus === "DADO_DE_BAJA") continue;

    fixedAssetsGrossCents = addMoney(fixedAssetsGrossCents, fa.acquisitionCostCents);
    accumulatedDepreciationCents = addMoney(
      accumulatedDepreciationCents,
      evaluated.accumulatedDepreciationCents,
    );
  }

  // 2. Estado de Resultados del período seleccionado
  const grossSalesNetOfIsvCents = sumMoney(periodInvoices.map((i) => i.subtotalCents));
  const salesReturnsCreditNotesCents = sumMoney(periodCreditNotes.map((cn) => cn.subtotalCents));
  const salesAdjustmentsDebitNotesCents = sumMoney(periodDebitNotes.map((dn) => dn.subtotalCents));
  const costOfSalesCents = sumMoney(periodPurchases.map((p) => p.costAmountCents));
  const operatingExpensesCents = sumMoney(
    periodPurchases.map((p) => addMoney(p.expenseAmountCents, p.nonDeductibleAmountCents)),
  );
  const nonDeductibleExpensesCents = sumMoney(periodPurchases.map((p) => p.nonDeductibleAmountCents));

  const incomeStatement = buildIncomeStatement({
    grossSalesNetOfIsvCents,
    salesReturnsCreditNotesCents,
    salesAdjustmentsDebitNotesCents,
    costOfSalesCents,
    operatingExpensesCents,
    depreciationExpenseCents: periodDepreciationExpenseCents,
    nonDeductibleExpensesCents,
    socialCapitalCents: company.socialCapitalCents,
    priorLegalReserveCents: company.priorLegalReserveCents,
    applySolidarityContribution: company.applySolidarityContribution,
  });

  // 3. Efectivo y equivalentes de efectivo
  let collectedFromSalesCents = 0;
  for (const inv of allInvoicesUpToCutoff) {
    let cashPaid = 0;
    let electronicPaid = 0;
    for (const p of inv.payments) {
      if (p.method === "EFECTIVO") cashPaid = addMoney(cashPaid, p.amountCents);
      else if (p.method === "TARJETA" || p.method === "TRANSFERENCIA") {
        electronicPaid = addMoney(electronicPaid, p.amountCents);
      }
    }
    const netCash = Math.max(0, subtractMoney(cashPaid, inv.changeCents));
    collectedFromSalesCents = addMoney(collectedFromSalesCents, addMoney(netCash, electronicPaid));
  }

  const collectedReceivablesCents = sumMoney(receivablePayments.map((rp) => rp.amountCents));
  const paidToSuppliersCents = sumMoney(payablePayments.map((pp) => pp.amountCents));
  const cashInMovementsCents = sumMoney(
    cashMovements.filter((m) => m.type === "INGRESO").map((m) => m.amountCents),
  );
  // Excluir retiros generados por pagos a proveedores ya contados en paidToSuppliersCents
  const otherCashOutCents = sumMoney(
    cashMovements
      .filter((m) => m.type === "RETIRO" && !m.reason.startsWith("Pago a proveedor "))
      .map((m) => m.amountCents),
  );

  const cashAndBanksCents = subtractMoney(
    addMoney(
      addMoney(company.openingCashCents, collectedFromSalesCents),
      addMoney(collectedReceivablesCents, cashInMovementsCents),
    ),
    addMoney(paidToSuppliersCents, otherCashOutCents),
  );

  // 4. Cuentas por cobrar comerciales (saldo vivo)
  const accountsReceivableCents = sumMoney(
    receivables.map((r) => Math.max(0, subtractMoney(r.originalAmountCents, r.paidAmountCents))),
  );

  // 5. Inventarios valorizados al costo histórico (NIIF PYMES Sección 13)
  let inventoryValueCents = 0;
  for (const prod of products) {
    if (prod.stockMilliUnits <= 0) continue;
    const unitCost =
      prod.unitCostCents > 0
        ? prod.unitCostCents
        : bigIntToSafeCents(roundDivHalfUp(BigInt(prod.unitPriceCents) * 65n, 100n));
    const productValue = bigIntToSafeCents(
      roundDivHalfUp(BigInt(prod.stockMilliUnits) * BigInt(unitCost), 1000n),
    );
    inventoryValueCents = addMoney(inventoryValueCents, productValue);
  }

  // 6. Posición neta de ISV (débito fiscal acumulado menos crédito fiscal ISV de compras)
  const isvDebitCents = subtractMoney(
    addMoney(
      sumMoney(allInvoicesUpToCutoff.map((i) => i.totalTaxCents)),
      sumMoney(allDebitNotesUpToCutoff.map((dn) => dn.totalTaxCents)),
    ),
    sumMoney(allCreditNotesUpToCutoff.map((cn) => cn.totalTaxCents)),
  );
  const isvCreditCents = sumMoney(
    allPurchasesUpToCutoff.map((p) => addMoney(p.isv15Cents, p.isv18Cents)),
  );

  // 7. Cuentas por pagar clasificadas en Corrientes, Crédito Corto Plazo (<= 365 días) y Largo Plazo (> 365 días)
  let currentPayablesCents = 0;
  let shortTermCreditPayablesCents = 0;
  let longTermCreditPayablesCents = 0;

  for (const pay of payables) {
    const balance = Math.max(0, subtractMoney(pay.originalAmountCents, pay.paidAmountCents));
    if (balance === 0) continue;

    if (pay.payableType === "CREDITO" && pay.installments.length > 0) {
      for (const inst of pay.installments) {
        const instBal = Math.max(0, subtractMoney(inst.amountCents, inst.paidAmountCents));
        if (instBal === 0) continue;
        const daysUntil = diffCalendarDays(asOfDateIso, inst.dueDate);
        if (daysUntil > 365) {
          longTermCreditPayablesCents = addMoney(longTermCreditPayablesCents, instBal);
        } else {
          shortTermCreditPayablesCents = addMoney(shortTermCreditPayablesCents, instBal);
        }
      }
    } else if (pay.payableType === "CREDITO") {
      const daysUntil = diffCalendarDays(asOfDateIso, pay.dueDate);
      if (daysUntil > 365) {
        longTermCreditPayablesCents = addMoney(longTermCreditPayablesCents, balance);
      } else {
        shortTermCreditPayablesCents = addMoney(shortTermCreditPayablesCents, balance);
      }
    } else {
      currentPayablesCents = addMoney(currentPayablesCents, balance);
    }
  }

  // 8. Balance General y Balanza de Comprobación
  const balanceSheet = buildBalanceSheet({
    cashAndBanksCents,
    accountsReceivableCents,
    inventoryValueCents,
    isvDebitCents,
    isvCreditCents,
    fixedAssetsGrossCents,
    accumulatedDepreciationCents,
    currentPayablesCents,
    shortTermCreditPayablesCents,
    longTermCreditPayablesCents,
    incomeTaxPayableCents: incomeStatement.totalIncomeTaxCents,
    socialCapitalCents: company.socialCapitalCents,
    priorLegalReserveCents: company.priorLegalReserveCents,
    periodLegalReserveAdditionCents: incomeStatement.legalReserveAdditionCents,
    periodNetIncomeCents: incomeStatement.netIncomeCents,
  });

  const trialBalance = buildTrialBalance(balanceSheet, incomeStatement);

  return {
    company: {
      legalName: company.legalName,
      tradeName: company.tradeName,
      rtn: company.rtn,
      socialCapitalCents: company.socialCapitalCents,
      priorLegalReserveCents: company.priorLegalReserveCents,
      openingCashCents: company.openingCashCents,
      applySolidarityContribution: company.applySolidarityContribution,
    },
    period: {
      year,
      month,
      scope,
      periodStartIso,
      asOfDateIso,
      asOfDateFormatted: formatHondurasDate(asOfDateIso),
      periodLabel,
    },
    incomeStatement,
    balanceSheet,
    trialBalance,
  };
}

export async function exportFixedAssetsCsvUseCase(asOfDate: Date = new Date()): Promise<string> {
  const asOfIso = formatIsoCalendarDate(asOfDate);
  const assets = await prisma.fixedAsset.findMany({ orderBy: { assetCode: "asc" } });
  const items = assets.map((fa) => {
    const asset: FixedAssetInput = {
      id: fa.id,
      assetCode: fa.assetCode,
      name: fa.name,
      category: fa.category as FixedAssetCategoryCode,
      acquisitionDate: fa.acquisitionDate,
      acquisitionCostCents: fa.acquisitionCostCents,
      residualValueCents: fa.residualValueCents,
      usefulLifeYears: fa.usefulLifeYears,
      status: fa.status === "DADO_DE_BAJA" ? "DADO_DE_BAJA" : "ACTIVO",
      disposalDate: fa.disposalDate,
      disposalAmountCents: fa.disposalAmountCents,
    };
    return { asset, evaluation: evaluateFixedAsset(asset, asOfIso) };
  });
  return exportFixedAssetsCsv(items);
}

export async function exportFinancialStatementsCsvUseCase(input: {
  year: number;
  month: number;
  scope: FinancialStatementScope;
}): Promise<string> {
  const data = await getFinancialStatementsUseCase(input);
  return exportFinancialStatementsCsv({
    companyName: data.company.legalName,
    rtn: data.company.rtn,
    periodLabel: data.period.periodLabel,
    asOfDateFormatted: data.period.asOfDateFormatted,
    incomeStatement: data.incomeStatement,
    balanceSheet: data.balanceSheet,
    trialBalance: data.trialBalance,
  });
}
