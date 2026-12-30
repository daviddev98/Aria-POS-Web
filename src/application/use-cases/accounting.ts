import { z } from "zod";
import { Clock, SystemClock } from "@/application/ports/clock";
import {
  createFixedAssetSchema,
  disposeFixedAssetSchema,
  updateAccountingConfigSchema,
} from "@/application/dto/schemas";
import {
  BankPaymentInstrument,
  BankTransactionCategory,
  computeBankLedger,
  getBankCategoryPolicy,
} from "@/domain/accounting/banking";
import {
  buildBalanceSheet,
  buildIncomeStatement,
  buildTrialBalance,
  exportFinancialStatementsCsv,
} from "@/domain/accounting/financial-statements";
import {
  computeJournalAccountBalances,
  JournalEntryStatus,
  JournalEntryType,
  PostedJournalEntryForLedger,
} from "@/domain/accounting/journal-entries";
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
    bankAccounts,
    postedJournalEntries,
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
    prisma.bankAccount.findMany({
      where: { isActive: true },
      include: {
        transactions: { orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }] },
      },
      orderBy: { accountCode: "asc" },
    }),
    prisma.journalEntry.findMany({
      where: { status: "CONTABILIZADA", entryDate: { lte: asOfDateIso } },
      include: { lines: true },
    }),
  ]);

  // Mayorización de partidas contables manuales (acumuladas al corte y del período)
  const domainJournalEntries: PostedJournalEntryForLedger[] = postedJournalEntries.map((je) => ({
    entryNumber: je.entryNumber,
    entryDate: je.entryDate,
    entryType: (je.entryType as JournalEntryType) || "DIARIO",
    status: (je.status as JournalEntryStatus) || "CONTABILIZADA",
    description: je.description,
    reference: je.reference,
    lines: je.lines.map((l) => ({
      accountCode: l.accountCode,
      accountName: l.accountName,
      memo: l.memo,
      debitCents: l.debitCents,
      creditCents: l.creditCents,
    })),
  }));

  const journalCumulativeMap = new Map(
    computeJournalAccountBalances(domainJournalEntries, { toDateIso: asOfDateIso }).map((b) => [
      b.code,
      b.naturalBalanceCents,
    ]),
  );
  const journalPeriodMap = new Map(
    computeJournalAccountBalances(domainJournalEntries, {
      fromDateIso: periodStartIso,
      toDateIso: asOfDateIso,
    }).map((b) => [b.code, b.naturalBalanceCents]),
  );
  const jCum = (code: string) => journalCumulativeMap.get(code) ?? 0;
  const jPer = (code: string) => journalPeriodMap.get(code) ?? 0;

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

  // 2. Cuentas bancarias (1102) e ingresos/gastos bancarios del período
  let bankBalancesCents = 0;
  let bankFinancialIncomeCents = 0;
  let bankFinancialExpensesCents = 0;
  let bankOperatingExpensesCents = 0;
  let bankDepositsFromCashUpToCutoffCents = 0;
  let bankWithdrawalsToCashUpToCutoffCents = 0;

  for (const acc of bankAccounts) {
    const ledger = computeBankLedger(
      acc.openingBalanceCents,
      acc.transactions.map((t) => ({
        id: t.id,
        transactionDate: t.transactionDate,
        direction: t.direction === "INGRESO" ? "INGRESO" : "EGRESO",
        category: t.category as BankTransactionCategory,
        paymentInstrument: t.paymentInstrument as BankPaymentInstrument,
        reference: t.reference,
        counterparty: t.counterparty,
        description: t.description,
        amountCents: t.amountCents,
        counterpartAccountCode: t.counterpartAccountCode,
        isReconciled: t.isReconciled,
        reconciledDate: t.reconciledDate,
        status: t.status === "ANULADA" ? "ANULADA" : "ACTIVA",
        createdAtIso: t.createdAt.toISOString(),
      })),
      { asOfDateIso, bankAccountCode: acc.accountCode },
    );

    bankBalancesCents = addMoney(bankBalancesCents, ledger.bookBalanceCents);

    for (const row of ledger.rows) {
      if (row.status !== "ACTIVA") continue;
      if (row.category === "DEPOSITO_CAJA") {
        bankDepositsFromCashUpToCutoffCents = addMoney(
          bankDepositsFromCashUpToCutoffCents,
          row.amountCents,
        );
      } else if (row.category === "RETIRO_A_CAJA") {
        bankWithdrawalsToCashUpToCutoffCents = addMoney(
          bankWithdrawalsToCashUpToCutoffCents,
          row.amountCents,
        );
      }

      if (row.transactionDate >= periodStartIso && row.transactionDate <= asOfDateIso) {
        const policy = getBankCategoryPolicy(row.category);
        if (policy.incomeStatementImpact === "FINANCIAL_INCOME") {
          bankFinancialIncomeCents = addMoney(bankFinancialIncomeCents, row.amountCents);
        } else if (policy.incomeStatementImpact === "FINANCIAL_EXPENSE") {
          bankFinancialExpensesCents = addMoney(bankFinancialExpensesCents, row.amountCents);
        } else if (policy.incomeStatementImpact === "OPERATING_EXPENSE") {
          bankOperatingExpensesCents = addMoney(bankOperatingExpensesCents, row.amountCents);
        }
      }
    }
  }

  // 3. Estado de Resultados del período seleccionado (integrando partidas contables del período)
  const grossSalesNetOfIsvCents = addMoney(
    sumMoney(periodInvoices.map((i) => i.subtotalCents)),
    jPer("4101"),
  );
  const salesReturnsCreditNotesCents = sumMoney(periodCreditNotes.map((cn) => cn.subtotalCents));
  const salesAdjustmentsDebitNotesCents = sumMoney(periodDebitNotes.map((dn) => dn.subtotalCents));
  const costOfSalesCents = addMoney(
    sumMoney(periodPurchases.map((p) => p.costAmountCents)),
    jPer("5101"),
  );
  const purchaseOperatingExpensesCents = sumMoney(
    periodPurchases.map((p) => addMoney(p.expenseAmountCents, p.nonDeductibleAmountCents)),
  );
  const journalOperatingExpensesCents = addMoney(
    addMoney(jPer("5201"), jPer("5204")),
    jPer("5205"),
  );
  const operatingExpensesCents = addMoney(
    addMoney(purchaseOperatingExpensesCents, bankOperatingExpensesCents),
    journalOperatingExpensesCents,
  );
  const totalDepreciationExpenseCents = addMoney(periodDepreciationExpenseCents, jPer("5202"));
  const totalFinancialIncomeCents = addMoney(
    bankFinancialIncomeCents,
    addMoney(jPer("4201"), jPer("4202")),
  );
  const totalFinancialExpensesCents = addMoney(bankFinancialExpensesCents, jPer("5203"));
  const nonDeductibleExpensesCents = sumMoney(periodPurchases.map((p) => p.nonDeductibleAmountCents));

  const adjustedSocialCapitalCents = addMoney(company.socialCapitalCents, jCum("3101"));
  const adjustedPriorLegalReserveCents = addMoney(company.priorLegalReserveCents, jCum("3201"));

  const incomeStatement = buildIncomeStatement({
    grossSalesNetOfIsvCents,
    salesReturnsCreditNotesCents,
    salesAdjustmentsDebitNotesCents,
    costOfSalesCents,
    operatingExpensesCents,
    depreciationExpenseCents: totalDepreciationExpenseCents,
    financialIncomeCents: totalFinancialIncomeCents,
    financialExpensesCents: totalFinancialExpensesCents,
    nonDeductibleExpensesCents,
    socialCapitalCents: adjustedSocialCapitalCents,
    priorLegalReserveCents: adjustedPriorLegalReserveCents,
    applySolidarityContribution: company.applySolidarityContribution,
  });

  // 4. Efectivo en caja (1101) y Bancos (1102)
  const hasBankAccounts = bankAccounts.length > 0;
  let collectedCashFromSalesCents = 0;
  let collectedElectronicFromSalesCents = 0;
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
    collectedCashFromSalesCents = addMoney(collectedCashFromSalesCents, netCash);
    collectedElectronicFromSalesCents = addMoney(
      collectedElectronicFromSalesCents,
      electronicPaid,
    );
  }

  const collectedReceivablesCashCents = sumMoney(
    receivablePayments
      .filter((rp) => !hasBankAccounts || rp.method === "EFECTIVO")
      .map((rp) => rp.amountCents),
  );
  const paidToSuppliersCashCents = sumMoney(
    payablePayments
      .filter((pp) => !hasBankAccounts || pp.method === "EFECTIVO")
      .map((pp) => pp.amountCents),
  );
  const cashInMovementsCents = sumMoney(
    cashMovements
      .filter((m) => m.type === "INGRESO" && !m.reason.startsWith("Retiro desde banco "))
      .map((m) => m.amountCents),
  );
  // Excluir retiros ya reflejados en pagos a proveedores o depósitos a banco
  const otherCashOutCents = sumMoney(
    cashMovements
      .filter(
        (m) =>
          m.type === "RETIRO" &&
          !m.reason.startsWith("Pago a proveedor ") &&
          !m.reason.startsWith("Depósito a banco "),
      )
      .map((m) => m.amountCents),
  );

  const salesIntoCashCents = hasBankAccounts
    ? collectedCashFromSalesCents
    : addMoney(collectedCashFromSalesCents, collectedElectronicFromSalesCents);

  const cashOnHandCents = subtractMoney(
    addMoney(
      addMoney(company.openingCashCents, salesIntoCashCents),
      addMoney(
        addMoney(collectedReceivablesCashCents, cashInMovementsCents),
        bankWithdrawalsToCashUpToCutoffCents,
      ),
    ),
    addMoney(
      addMoney(paidToSuppliersCashCents, otherCashOutCents),
      bankDepositsFromCashUpToCutoffCents,
    ),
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

  // 8. Balance General y Balanza de Comprobación (incluyendo saldos acumulados de partidas manuales)
  const finalCashOnHandCents = addMoney(cashOnHandCents, jCum("1101"));
  const finalBankBalancesCents = addMoney(bankBalancesCents, jCum("1102"));
  const finalCashAndBanksCents = addMoney(finalCashOnHandCents, finalBankBalancesCents);

  const balanceSheet = buildBalanceSheet({
    cashAndBanksCents: finalCashAndBanksCents,
    cashOnHandCents: finalCashOnHandCents,
    bankBalancesCents: finalBankBalancesCents,
    accountsReceivableCents: addMoney(accountsReceivableCents, jCum("1103")),
    inventoryValueCents: addMoney(inventoryValueCents, jCum("1104")),
    prepaidAndOtherCurrentAssetsCents: jCum("1106"),
    isvDebitCents: addMoney(isvDebitCents, jCum("2103")),
    isvCreditCents: addMoney(isvCreditCents, jCum("1105")),
    fixedAssetsGrossCents: addMoney(fixedAssetsGrossCents, jCum("1201")),
    accumulatedDepreciationCents: addMoney(accumulatedDepreciationCents, jCum("1209")),
    currentPayablesCents: addMoney(currentPayablesCents, jCum("2101")),
    shortTermCreditPayablesCents: addMoney(shortTermCreditPayablesCents, jCum("2102")),
    laborAndOtherCurrentLiabilitiesCents: jCum("2105"),
    longTermCreditPayablesCents: addMoney(longTermCreditPayablesCents, jCum("2201")),
    incomeTaxPayableCents: addMoney(incomeStatement.totalIncomeTaxCents, jCum("2104")),
    socialCapitalCents: adjustedSocialCapitalCents,
    priorLegalReserveCents: adjustedPriorLegalReserveCents,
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
