import {
  AccountingBookSource,
  buildAccountingBooks,
  exportGeneralJournalCsv,
  exportGeneralLedgerCsv,
  RawBookEntry,
  RawBookEntryLine,
} from "@/domain/accounting/accounting-books";
import { buildAccountingBooksExcelBuffer } from "@/infrastructure/exports/accounting-books-excel";
import {
  calculatePeriodDepreciationExpenseCents,
  FixedAssetCategoryCode,
  FixedAssetInput,
} from "@/domain/accounting/fixed-assets";
import { formatHondurasDate, formatIsoCalendarDate } from "@/domain/sar/dates";
import { addMoney, subtractMoney, sumMoney } from "@/domain/sar/money";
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

export type AccountingBookScope = "MONTH" | "YEAR";
export type AccountingBookSourceFilter = "ALL" | "MANUAL" | "OPERATIONAL";

export async function getAccountingBooksUseCase(input: {
  year: number;
  month: number;
  scope: AccountingBookScope;
  sourceFilter?: AccountingBookSourceFilter;
}) {
  const { year, month, scope } = input;
  const sourceFilter = input.sourceFilter ?? "ALL";

  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const periodEndIso = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const periodStartIso =
    scope === "YEAR" ? `${year}-01-01` : `${year}-${String(month).padStart(2, "0")}-01`;
  const periodLabel =
    scope === "YEAR"
      ? `Ejercicio ${year} (al ${formatHondurasDate(periodEndIso)})`
      : `${MONTH_NAMES[month - 1] ?? String(month)} ${year}`;

  const [
    company,
    invoices,
    creditNotes,
    debitNotes,
    purchases,
    receivablePayments,
    payablePayments,
    bankAccounts,
    bankTransactions,
    fixedAssets,
    journalEntries,
  ] = await Promise.all([
    prisma.company.findFirstOrThrow(),
    prisma.invoice.findMany({
      where: { status: "EMITIDA", issueDateHonduras: { lte: periodEndIso } },
      include: { payments: true },
      orderBy: [{ issueDateHonduras: "asc" }, { issuedAt: "asc" }],
    }),
    prisma.creditNote.findMany({
      where: { status: "EMITIDA", issueDateHonduras: { lte: periodEndIso } },
      include: { originInvoice: { select: { isCreditSale: true } } },
      orderBy: [{ issueDateHonduras: "asc" }, { issuedAt: "asc" }],
    }),
    prisma.debitNote.findMany({
      where: { status: "EMITIDA", issueDateHonduras: { lte: periodEndIso } },
      include: { originInvoice: { select: { isCreditSale: true } } },
      orderBy: [{ issueDateHonduras: "asc" }, { issuedAt: "asc" }],
    }),
    prisma.purchase.findMany({
      where: { accountingDate: { lte: periodEndIso } },
      include: {
        supplier: { select: { name: true } },
        payable: { select: { payableType: true } },
      },
      orderBy: [{ accountingDate: "asc" }, { createdAt: "asc" }],
    }),
    prisma.receivablePayment.findMany({
      include: {
        receivable: {
          include: {
            customer: { select: { name: true } },
            invoice: { select: { documentNumber: true } },
          },
        },
      },
      orderBy: { paidAt: "asc" },
    }),
    prisma.payablePayment.findMany({
      include: {
        payable: {
          include: { supplier: { select: { name: true } } },
        },
      },
      orderBy: { paidAt: "asc" },
    }),
    prisma.bankAccount.findMany({ where: { isActive: true } }),
    prisma.bankTransaction.findMany({
      where: { status: "ACTIVA", transactionDate: { lte: periodEndIso } },
      include: { bankAccount: { select: { accountCode: true, bankName: true } } },
      orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }],
    }),
    prisma.fixedAsset.findMany({ orderBy: { assetCode: "asc" } }),
    prisma.journalEntry.findMany({
      where: { status: "CONTABILIZADA", entryDate: { lte: periodEndIso } },
      include: { lines: { orderBy: { lineNumber: "asc" } } },
      orderBy: [{ entryDate: "asc" }, { entryNumber: "asc" }],
    }),
  ]);

  const rawEntries: RawBookEntry[] = [];

  // 1. Facturas emitidas (Ventas POS)
  for (const inv of invoices) {
    let cashPaid = 0;
    let bankPaid = 0;
    let creditPaid = 0;
    for (const p of inv.payments) {
      if (p.method === "EFECTIVO") cashPaid = addMoney(cashPaid, p.amountCents);
      else if (p.method === "TARJETA" || p.method === "TRANSFERENCIA") {
        bankPaid = addMoney(bankPaid, p.amountCents);
      } else if (p.method === "CREDITO") {
        creditPaid = addMoney(creditPaid, p.amountCents);
      }
    }
    const netCash = Math.max(0, subtractMoney(cashPaid, inv.changeCents));
    const debitSum = addMoney(addMoney(netCash, bankPaid), creditPaid);

    const lines: RawBookEntryLine[] = [];
    if (debitSum === inv.totalCents) {
      if (netCash > 0) {
        lines.push({
          accountCode: "1101",
          memo: "Cobro en efectivo POS",
          debitCents: netCash,
          creditCents: 0,
        });
      }
      if (bankPaid > 0) {
        lines.push({
          accountCode: "1102",
          memo: "Cobro tarjeta / transferencia",
          debitCents: bankPaid,
          creditCents: 0,
        });
      }
      if (creditPaid > 0) {
        lines.push({
          accountCode: "1103",
          memo: "Venta al crédito a cliente",
          debitCents: creditPaid,
          creditCents: 0,
        });
      }
    } else if (inv.totalCents > 0) {
      lines.push({
        accountCode: inv.isCreditSale ? "1103" : "1101",
        memo: inv.isCreditSale ? "Venta al crédito" : "Cobro venta POS",
        debitCents: inv.totalCents,
        creditCents: 0,
      });
    }

    if (inv.subtotalCents > 0) {
      lines.push({
        accountCode: "4101",
        memo: `Base neta factura ${inv.documentNumber}`,
        debitCents: 0,
        creditCents: inv.subtotalCents,
      });
    }
    if (inv.totalTaxCents > 0) {
      lines.push({
        accountCode: "2103",
        memo: "ISV débito fiscal trasladado",
        debitCents: 0,
        creditCents: inv.totalTaxCents,
      });
    }

    rawEntries.push({
      id: `inv-${inv.id}`,
      entryDate: inv.issueDateHonduras,
      sortKey: `${inv.issuedAt.toISOString()}-1-inv-${inv.documentNumber}`,
      reference: inv.documentNumber,
      source: "VENTA",
      description: `Factura emitida a ${inv.customerNameSnapshot}`,
      lines,
    });
  }

  // 2. Notas de Crédito (07)
  for (const cn of creditNotes) {
    const lines: RawBookEntryLine[] = [];
    if (cn.subtotalCents > 0) {
      lines.push({
        accountCode: "4101",
        memo: `Devolución / rebaja sobre ${cn.originDocumentNumber}`,
        debitCents: cn.subtotalCents,
        creditCents: 0,
      });
    }
    if (cn.totalTaxCents > 0) {
      lines.push({
        accountCode: "2103",
        memo: "Reversión ISV por nota de crédito",
        debitCents: cn.totalTaxCents,
        creditCents: 0,
      });
    }
    if (cn.totalCents > 0) {
      lines.push({
        accountCode: cn.originInvoice.isCreditSale ? "1103" : "1101",
        memo: `Crédito a ${cn.customerNameSnapshot}`,
        debitCents: 0,
        creditCents: cn.totalCents,
      });
    }

    rawEntries.push({
      id: `cn-${cn.id}`,
      entryDate: cn.issueDateHonduras,
      sortKey: `${cn.issuedAt.toISOString()}-2-cn-${cn.documentNumber}`,
      reference: cn.documentNumber,
      source: "NOTA_CREDITO",
      description: `Nota de Crédito a ${cn.customerNameSnapshot} (${cn.reason})`,
      lines,
    });
  }

  // 3. Notas de Débito (08)
  for (const dn of debitNotes) {
    const lines: RawBookEntryLine[] = [];
    if (dn.totalCents > 0) {
      lines.push({
        accountCode: dn.originInvoice.isCreditSale ? "1103" : "1101",
        memo: `Cargo adicional a ${dn.customerNameSnapshot}`,
        debitCents: dn.totalCents,
        creditCents: 0,
      });
    }
    if (dn.subtotalCents > 0) {
      lines.push({
        accountCode: "4101",
        memo: `Ajuste sobre ${dn.originDocumentNumber}`,
        debitCents: 0,
        creditCents: dn.subtotalCents,
      });
    }
    if (dn.totalTaxCents > 0) {
      lines.push({
        accountCode: "2103",
        memo: "ISV débito nota de débito",
        debitCents: 0,
        creditCents: dn.totalTaxCents,
      });
    }

    rawEntries.push({
      id: `dn-${dn.id}`,
      entryDate: dn.issueDateHonduras,
      sortKey: `${dn.issuedAt.toISOString()}-3-dn-${dn.documentNumber}`,
      reference: dn.documentNumber,
      source: "NOTA_DEBITO",
      description: `Nota de Débito a ${dn.customerNameSnapshot} (${dn.reason})`,
      lines,
    });
  }

  // 4. Compras y DMC
  for (const pur of purchases) {
    if (pur.totalCents <= 0) continue;
    const isvTotal = addMoney(pur.isv15Cents, pur.isv18Cents);
    const netBase = subtractMoney(pur.totalCents, isvTotal);
    const expCombined = addMoney(pur.expenseAmountCents, pur.nonDeductibleAmountCents);
    const allocatedBase = addMoney(pur.costAmountCents, expCombined);
    const unallocatedDiff = subtractMoney(netBase, allocatedBase);

    const lines: RawBookEntryLine[] = [];
    if (pur.costAmountCents > 0) {
      lines.push({
        accountCode: "5101",
        memo: "Costo de mercadería / compras",
        debitCents: pur.costAmountCents,
        creditCents: 0,
      });
    }
    if (expCombined > 0) {
      lines.push({
        accountCode: "5201",
        memo: "Gastos operativos registrados en compra",
        debitCents: expCombined,
        creditCents: 0,
      });
    }
    if (unallocatedDiff > 0) {
      lines.push({
        accountCode: "1104",
        memo: "Compra de inventarios / saldo base",
        debitCents: unallocatedDiff,
        creditCents: 0,
      });
    }
    if (isvTotal > 0) {
      lines.push({
        accountCode: "1105",
        memo: "Crédito fiscal ISV compras",
        debitCents: isvTotal,
        creditCents: 0,
      });
    }

    const creditAccount = pur.payable
      ? pur.payable.payableType === "CREDITO"
        ? "2102"
        : "2101"
      : "1102";

    // Si allocatedBase superó netBase (caso borde), balancear exacto con totalDebits
    const totalDebits = sumMoney(lines.map((l) => l.debitCents));
    lines.push({
      accountCode: creditAccount,
      memo: pur.payable ? "Obligación a proveedor" : "Pago compra de contado",
      debitCents: 0,
      creditCents: totalDebits,
    });

    rawEntries.push({
      id: `pur-${pur.id}`,
      entryDate: pur.accountingDate,
      sortKey: `${pur.accountingDate}T12:00:00Z-4-pur-${pur.id}`,
      reference: pur.documentNumber,
      source: "COMPRA",
      description: `Compra (${pur.documentClass}) a ${pur.supplier.name}`,
      lines,
    });
  }

  // 5. Cobros de Cuentas por Cobrar
  for (const rp of receivablePayments) {
    const paidDateIso = formatIsoCalendarDate(rp.paidAt);
    if (paidDateIso > periodEndIso) continue;
    rawEntries.push({
      id: `rp-${rp.id}`,
      entryDate: paidDateIso,
      sortKey: `${rp.paidAt.toISOString()}-5-rp-${rp.id}`,
      reference: rp.reference ?? rp.receivable.invoice.documentNumber,
      source: "COBRO_CXC",
      description: `Cobro CxC de ${rp.receivable.customer.name} (${rp.method})`,
      lines: [
        {
          accountCode: rp.method === "EFECTIVO" ? "1101" : "1102",
          memo: `Ingreso por cobro ${rp.method}`,
          debitCents: rp.amountCents,
          creditCents: 0,
        },
        {
          accountCode: "1103",
          memo: `Abono factura ${rp.receivable.invoice.documentNumber}`,
          debitCents: 0,
          creditCents: rp.amountCents,
        },
      ],
    });
  }

  // 6. Pagos de Cuentas por Pagar
  for (const pp of payablePayments) {
    const paidDateIso = formatIsoCalendarDate(pp.paidAt);
    if (paidDateIso > periodEndIso) continue;
    const liabAcc = pp.payable.payableType === "CREDITO" ? "2102" : "2101";
    rawEntries.push({
      id: `pp-${pp.id}`,
      entryDate: paidDateIso,
      sortKey: `${pp.paidAt.toISOString()}-6-pp-${pp.id}`,
      reference: pp.reference ?? pp.payable.documentReference,
      source: "PAGO_CXP",
      description: `Pago a proveedor ${pp.payable.supplier.name} (${pp.method})`,
      lines: [
        {
          accountCode: liabAcc,
          memo: `Cancelación / abono ${pp.payable.documentReference}`,
          debitCents: pp.amountCents,
          creditCents: 0,
        },
        {
          accountCode: pp.method === "EFECTIVO" ? "1101" : "1102",
          memo: `Desembolso por ${pp.method}`,
          debitCents: 0,
          creditCents: pp.amountCents,
        },
      ],
    });
  }

  // 7. Movimientos Bancarios (sin duplicar pagos CxP/CxC vinculados ni traspasos emparejados)
  const seenTransferGroups = new Set<string>();
  for (const btx of bankTransactions) {
    if (btx.payablePaymentId || btx.receivablePaymentId) continue;

    if (btx.transferGroupId) {
      if (seenTransferGroups.has(btx.transferGroupId)) continue;
      seenTransferGroups.add(btx.transferGroupId);
      const isOut = btx.direction === "EGRESO";
      rawEntries.push({
        id: `btrf-${btx.transferGroupId}`,
        entryDate: btx.transactionDate,
        sortKey: `${btx.createdAt.toISOString()}-7-btrf-${btx.transferGroupId}`,
        reference: btx.reference ?? btx.transferGroupId,
        source: "BANCO",
        description: `Traspaso entre cuentas bancarias: ${btx.description}`,
        lines: [
          {
            accountCode: "1102",
            memo: isOut
              ? `Ingreso en ${btx.counterparty ?? "cuenta destino"}`
              : `Ingreso en ${btx.bankAccount.bankName} (${btx.bankAccount.accountCode})`,
            debitCents: btx.amountCents,
            creditCents: 0,
          },
          {
            accountCode: "1102",
            memo: isOut
              ? `Salida de ${btx.bankAccount.bankName} (${btx.bankAccount.accountCode})`
              : `Salida de ${btx.counterparty ?? "cuenta origen"}`,
            debitCents: 0,
            creditCents: btx.amountCents,
          },
        ],
      });
      continue;
    }

    const isIn = btx.direction === "INGRESO";
    rawEntries.push({
      id: `btx-${btx.id}`,
      entryDate: btx.transactionDate,
      sortKey: `${btx.createdAt.toISOString()}-7-btx-${btx.id}`,
      reference: btx.reference ?? btx.bankAccount.accountCode,
      source: "BANCO",
      description: `${btx.bankAccount.bankName} (${btx.bankAccount.accountCode}): ${btx.description}`,
      lines: isIn
        ? [
            {
              accountCode: "1102",
              memo: `${btx.bankAccount.accountCode} · ${btx.paymentInstrument}`,
              debitCents: btx.amountCents,
              creditCents: 0,
            },
            {
              accountCode: btx.counterpartAccountCode,
              memo: btx.counterparty ?? btx.category,
              debitCents: 0,
              creditCents: btx.amountCents,
            },
          ]
        : [
            {
              accountCode: btx.counterpartAccountCode,
              memo: btx.counterparty ?? btx.category,
              debitCents: btx.amountCents,
              creditCents: 0,
            },
            {
              accountCode: "1102",
              memo: `${btx.bankAccount.accountCode} · ${btx.paymentInstrument}`,
              debitCents: 0,
              creditCents: btx.amountCents,
            },
          ],
    });
  }

  // 8. Asiento de Depreciación del Período de Activos Fijos (PPE)
  let periodDepreciationCents = 0;
  for (const fa of fixedAssets) {
    const assetInput: FixedAssetInput = {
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
    periodDepreciationCents = addMoney(
      periodDepreciationCents,
      calculatePeriodDepreciationExpenseCents(assetInput, periodStartIso, periodEndIso),
    );
  }
  if (periodDepreciationCents > 0) {
    rawEntries.push({
      id: `depr-${periodStartIso}-${periodEndIso}`,
      entryDate: periodEndIso,
      sortKey: `${periodEndIso}T23:59:59Z-8-depr`,
      reference: `DEPR-${year}-${String(month).padStart(2, "0")}`,
      source: "DEPRECIACION",
      description: `Depreciación en línea recta de Propiedad, Planta y Equipo (${periodLabel})`,
      lines: [
        {
          accountCode: "5202",
          memo: "Gasto por depreciación del período (SAR Honduras)",
          debitCents: periodDepreciationCents,
          creditCents: 0,
        },
        {
          accountCode: "1209",
          memo: "Depreciación acumulada PPE",
          debitCents: 0,
          creditCents: periodDepreciationCents,
        },
      ],
    });
  }

  // 9. Partidas Contables Manuales Contabilizadas
  for (const je of journalEntries) {
    rawEntries.push({
      id: `je-${je.id}`,
      entryDate: je.entryDate,
      sortKey: `${je.createdAt.toISOString()}-9-je-${je.entryNumber}`,
      reference: je.entryNumber,
      source: "MANUAL",
      description: je.description,
      lines: je.lines.map((l) => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        memo: l.memo,
        debitCents: l.debitCents,
        creditCents: l.creditCents,
      })),
    });
  }

  const bankOpeningSum = sumMoney(bankAccounts.map((b) => b.openingBalanceCents));
  const initialOpeningBalances: Record<string, number> =
    sourceFilter === "MANUAL"
      ? {}
      : {
          "1101": company.openingCashCents,
          "1102": bankOpeningSum,
          "3101": company.socialCapitalCents,
          "3201": company.priorLegalReserveCents,
        };

  const books = buildAccountingBooks({
    entries: rawEntries,
    periodStartIso,
    periodEndIso,
    sourceFilter,
    initialOpeningBalances,
  });

  return {
    company: {
      legalName: company.legalName,
      tradeName: company.tradeName,
      rtn: company.rtn,
      headquartersAddress: company.headquartersAddress,
    },
    period: {
      year,
      month,
      scope,
      sourceFilter,
      periodStartIso,
      periodEndIso,
      periodStartFormatted: formatHondurasDate(periodStartIso),
      periodEndFormatted: formatHondurasDate(periodEndIso),
      periodLabel,
    },
    books,
  };
}

export async function exportAccountingBookCsvUseCase(input: {
  book: "diario" | "mayor";
  year: number;
  month: number;
  scope: AccountingBookScope;
  sourceFilter: AccountingBookSourceFilter;
}): Promise<string> {
  const data = await getAccountingBooksUseCase({
    year: input.year,
    month: input.month,
    scope: input.scope,
    sourceFilter: input.sourceFilter,
  });

  if (input.book === "mayor") {
    return exportGeneralLedgerCsv({
      companyName: data.company.legalName,
      rtn: data.company.rtn,
      periodLabel: data.period.periodLabel,
      ledger: data.books.ledger,
    });
  }

  return exportGeneralJournalCsv({
    companyName: data.company.legalName,
    rtn: data.company.rtn,
    periodLabel: data.period.periodLabel,
    journal: data.books.journal,
  });
}

export async function exportAccountingBookExcelUseCase(input: {
  book: "diario" | "mayor" | "ambos";
  year: number;
  month: number;
  scope: AccountingBookScope;
  sourceFilter: AccountingBookSourceFilter;
  entrySource?: "TODOS" | AccountingBookSource;
  search?: string;
  accountCode?: string;
}): Promise<Buffer> {
  const data = await getAccountingBooksUseCase({
    year: input.year,
    month: input.month,
    scope: input.scope,
    sourceFilter: input.sourceFilter,
  });

  const q = (input.search ?? "").trim().toLowerCase();
  const filteredJournalEntries = data.books.journal.entries.filter((entry) => {
    if (input.entrySource && input.entrySource !== "TODOS" && entry.source !== input.entrySource) {
      return false;
    }
    if (q.length > 0) {
      const lineHay = entry.lines
        .map((l) => `${l.accountCode} ${l.accountName} ${l.memo ?? ""}`)
        .join(" ");
      const hay =
        `${entry.seatCode} ${entry.reference} ${entry.description} ${entry.sourceLabel} ${lineHay}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activeLedgerAccounts = data.books.ledger.accounts.filter(
    (a) => a.movements.length > 0 || a.openingBalanceCents !== 0,
  );
  const accountCode = input.accountCode ?? "ALL_ACTIVE";
  const visibleLedgerAccounts =
    accountCode === "ALL_CATALOG"
      ? data.books.ledger.accounts
      : accountCode === "ALL_ACTIVE"
        ? activeLedgerAccounts
        : data.books.ledger.accounts.filter((a) => a.code === accountCode);

  return buildAccountingBooksExcelBuffer({
    book: input.book,
    company: {
      legalName: data.company.legalName,
      rtn: data.company.rtn,
    },
    period: {
      periodLabel: data.period.periodLabel,
      periodStartFormatted: data.period.periodStartFormatted,
      periodEndFormatted: data.period.periodEndFormatted,
    },
    books: data.books,
    filteredJournalEntries,
    visibleLedgerAccounts,
  });
}
