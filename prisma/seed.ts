import { PrismaClient } from "@prisma/client";
import { amountInWordsLempiras } from "../src/domain/sar/amount-in-words";
import { formatDocumentNumber } from "../src/domain/sar/document-number";
import { formatIsoCalendarDate } from "../src/domain/sar/dates";
import { calculateInvoiceTotals, InvoiceLineInput } from "../src/domain/sar/invoice-calculator";
import { calculateIsvForBase } from "../src/domain/sar/tax";
import {
  allocatePaymentToInstallments,
  generateInstallmentSchedule,
} from "../src/domain/sales/payables";
import {
  calculateDefaultResidualCents,
  FIXED_ASSET_CATEGORIES,
  FixedAssetCategoryCode,
} from "../src/domain/accounting/fixed-assets";
import {
  BankPaymentInstrument,
  BankTransactionCategory,
  BankTransactionDirection,
  calculateBankReconciliation,
  getBankCategoryPolicy,
} from "../src/domain/accounting/banking";
import {
  formatJournalEntryNumber,
  JournalEntryStatus,
  JournalEntryType,
  validateJournalEntryLines,
} from "../src/domain/accounting/journal-entries";
import { formatTripCode } from "../src/domain/fleet/transport";
import { buildHondurasDemoEan13 } from "../src/domain/inventory/barcode";
import { appendAuditEntry } from "../src/infrastructure/audit/prisma-audit-log";

const prisma = new PrismaClient();

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 86_400_000);
}

function isoDateOffset(base: Date, days: number): string {
  return formatIsoCalendarDate(addDays(base, days));
}

async function main() {
  console.log("Sembrando base de datos demo de Aria (SAR Honduras)...");

  // Limpiar en orden de dependencias
  await prisma.auditLogEntry.deleteMany();
  await prisma.fleetExpense.deleteMany();
  await prisma.fleetTrip.deleteMany();
  await prisma.fleetMaintenance.deleteMany();
  await prisma.fleetUnit.deleteMany();
  await prisma.journalEntryLine.deleteMany();
  await prisma.journalEntry.deleteMany();
  await prisma.bankReconciliation.deleteMany();
  await prisma.bankTransaction.deleteMany();
  await prisma.bankAccount.deleteMany();
  await prisma.fixedAsset.deleteMany();
  await prisma.payablePayment.deleteMany();
  await prisma.payableInstallment.deleteMany();
  await prisma.payable.deleteMany();
  await prisma.receivablePayment.deleteMany();
  await prisma.receivable.deleteMany();
  await prisma.noteLine.deleteMany();
  await prisma.creditNote.deleteMany();
  await prisma.debitNote.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoiceTaxSummary.deleteMany();
  await prisma.invoiceLine.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.cashMovement.deleteMany();
  await prisma.cashSession.deleteMany();
  await prisma.purchase.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.product.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.caiAuthorization.deleteMany();
  await prisma.emissionPoint.deleteMany();
  await prisma.establishment.deleteMany();
  await prisma.company.deleteMany();
  await prisma.user.deleteMany();

  const now = new Date();
  const prevMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15, 16, 0, 0));

  // 1. Usuarios iniciales (preparados para enlace futuro con autenticación real)
  const [cajero, supervisor, admin] = await Promise.all([
    prisma.user.create({
      data: {
        name: "Sofía Mendoza",
        email: "sofia.mendoza@laceiba.hn",
        role: "CAJERO",
        phone: "9845-2109",
        jobTitle: "Cajera Principal POS",
        department: "Ventas y Caja",
        authProvider: "LOCAL",
      },
    }),
    prisma.user.create({
      data: {
        name: "Carlos Hernández",
        email: "carlos.hernandez@laceiba.hn",
        role: "SUPERVISOR",
        phone: "9712-8834",
        jobTitle: "Supervisor Comercial y Operaciones",
        department: "Operaciones",
        authProvider: "LOCAL",
      },
    }),
    prisma.user.create({
      data: {
        name: "Elena Valladares",
        email: "elena.valladares@laceiba.hn",
        role: "ADMINISTRADOR",
        phone: "9921-4510",
        jobTitle: "Gerente Administrativa y Contable",
        department: "Administración y Finanzas",
        authProvider: "LOCAL",
      },
    }),
  ]);

  // 2. Empresa demo ficticia (Honduras)
  const company = await prisma.company.create({
    data: {
      rtn: "08019026123456",
      legalName: "Distribuidora La Ceiba, S. de R.L.",
      tradeName: "Distribuidora La Ceiba",
      headquartersAddress:
        "Boulevard Morazán, Col. Palmira, Local 12, Tegucigalpa, M.D.C., Francisco Morazán",
      phone: "2234-5678",
      email: "facturacion@distribuidoralaceiba.hn",
      emissionModality: "AUTOIMPRESOR",
      fiscalMode: "CAI_LOCAL",
      consumerFinalThresholdCents: 1_000_000, // L 10,000.00
      caiWarnPercent: 20,
      caiCritPercent: 5,
      caiWarnDays: 30,
      caiCritDays: 7,
      openingCashCents: 12_000_000, // L 120,000.00 en efectivo (bancos se llevan en 1102)
      isDemoMode: true,
    },
  });

  const establishment = await prisma.establishment.create({
    data: {
      companyId: company.id,
      code: "000",
      name: "Casa Matriz Tegucigalpa",
      address:
        "Boulevard Morazán, Col. Palmira, Local 12, Tegucigalpa, M.D.C., Francisco Morazán",
    },
  });

  const emissionPoint = await prisma.emissionPoint.create({
    data: {
      establishmentId: establishment.id,
      code: "001",
      name: "Caja Principal 001",
      isActive: true,
    },
  });

  // 3. Autorizaciones CAI ficticias (formato oficial 6-6-6-6-6-2):
  // - Factura 01 vigente y amplia (VERDE)
  // - Factura 01 vencida (BLOQUEADO con aviso art. 42)
  // - Nota de Crédito 07 con poco rango restante (ROJO - 5%)
  // - Nota de Débito 08 próxima a vencer / rango bajo (AMARILLO)
  const caiFacturaActiva = await prisma.caiAuthorization.create({
    data: {
      emissionPointId: emissionPoint.id,
      documentTypeCode: "01",
      cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
      rangeStart: 1,
      rangeEnd: 500,
      nextCorrelative: 1,
      expirationDate: isoDateOffset(now, 180),
      isActive: true,
    },
  });

  const caiFacturaVencida = await prisma.caiAuthorization.create({
    data: {
      emissionPointId: emissionPoint.id,
      documentTypeCode: "01",
      cai: "08FA14-CB0900-0C65D1-521C07-039B9E-8C",
      rangeStart: 1,
      rangeEnd: 200,
      nextCorrelative: 185, // 16 documentos sin usar -> aviso art. 42
      expirationDate: isoDateOffset(now, -12),
      isActive: false,
    },
  });

  const caiNotaCredito = await prisma.caiAuthorization.create({
    data: {
      emissionPointId: emissionPoint.id,
      documentTypeCode: "07",
      cai: "29BC35-FE2000-2E87F1-743E19-25BDBG-7A",
      rangeStart: 1,
      rangeEnd: 100,
      nextCorrelative: 96, // 5 disponibles = 5% -> ROJO
      expirationDate: isoDateOffset(now, 65),
      isActive: true,
    },
  });

  const caiNotaDebito = await prisma.caiAuthorization.create({
    data: {
      emissionPointId: emissionPoint.id,
      documentTypeCode: "08",
      cai: "39CD45-AF3000-3F98A2-854F20-36CECH-6B",
      rangeStart: 1,
      rangeEnd: 100,
      nextCorrelative: 83, // 18% restante y 22 días -> AMARILLO
      expirationDate: isoDateOffset(now, 22),
      isActive: true,
    },
  });

  await appendAuditEntry(prisma, {
    eventType: "CAI_CREATED",
    entityType: "CaiAuthorization",
    entityId: caiFacturaActiva.id,
    payload: {
      cai: caiFacturaActiva.cai,
      documentTypeCode: "01",
      range: "1-500",
      expirationDate: caiFacturaActiva.expirationDate,
    },
    createdAt: addDays(prevMonthDate, -5),
    actorUserId: admin.id,
    actorName: admin.name,
  });

  await appendAuditEntry(prisma, {
    eventType: "CAI_CREATED",
    entityType: "CaiAuthorization",
    entityId: caiFacturaVencida.id,
    payload: {
      cai: caiFacturaVencida.cai,
      documentTypeCode: "01",
      status: "HISTÓRICO_VENCIDO",
    },
    createdAt: addDays(prevMonthDate, -4),
    actorUserId: admin.id,
    actorName: admin.name,
  });

  // 4. Catálogo de 30 productos hondureños (abarrotes, ferretería, 18%, exentos, exonerado, tasa cero)
  const productSeeds = [
    // Abarrotes gravados 15%
    { sku: "ABA-001", name: "Aceite Vegetal Mazola 900 ml", category: "Abarrotes", unit: "BOT", unitPriceCents: 7800, taxTreatment: "GRAVADO_15", priceIncludesIsv: true, stock: 85000, min: 15000 },
    { sku: "ABA-002", name: "Café Molido El Indio 454 g", category: "Abarrotes", unit: "BOL", unitPriceCents: 11500, taxTreatment: "GRAVADO_15", priceIncludesIsv: true, stock: 60000, min: 10000 },
    { sku: "ABA-003", name: "Salsa de Tomate Naturas 200 g", category: "Abarrotes", unit: "UND", unitPriceCents: 2200, taxTreatment: "GRAVADO_15", priceIncludesIsv: true, stock: 120000, min: 20000 },
    { sku: "ABA-004", name: "Detergente en Polvo Xedex 1 kg", category: "Abarrotes", unit: "BOL", unitPriceCents: 8900, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 45000, min: 10000 },
    { sku: "ABA-005", name: "Papel Higiénico Scott 12 Rollos", category: "Abarrotes", unit: "PAQ", unitPriceCents: 14500, taxTreatment: "GRAVADO_15", priceIncludesIsv: true, stock: 38000, min: 10000 },
    { sku: "ABA-006", name: "Galletas Surtidas Pozuelo Caja", category: "Abarrotes", unit: "CAJ", unitPriceCents: 9500, taxTreatment: "GRAVADO_15", priceIncludesIsv: true, stock: 50000, min: 8000 },
    { sku: "ABA-007", name: "Refresco Coca-Cola 2.5 L", category: "Abarrotes", unit: "BOT", unitPriceCents: 5200, taxTreatment: "GRAVADO_15", priceIncludesIsv: true, stock: 95000, min: 24000 },
    { sku: "ABA-008", name: "Jabón Líquido Lavaplatos Axión 750 ml", category: "Abarrotes", unit: "BOT", unitPriceCents: 6800, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 3000, min: 10000 }, // stock bajo!

    // Exentos (canasta básica configurable)
    { sku: "EXE-001", name: "Frijol Rojo Nacional (Exento - Configurable) 5 lb", category: "Canasta Básica (Exento)", unit: "BOL", unitPriceCents: 12500, taxTreatment: "EXENTO", priceIncludesIsv: false, stock: 90000, min: 15000 },
    { sku: "EXE-002", name: "Arroz Blanco Clasificado (Exento - Configurable) 5 lb", category: "Canasta Básica (Exento)", unit: "BOL", unitPriceCents: 8500, taxTreatment: "EXENTO", priceIncludesIsv: false, stock: 110000, min: 20000 },
    { sku: "EXE-003", name: "Harina de Maíz Maseca (Exento - Configurable) 2 lb", category: "Canasta Básica (Exento)", unit: "BOL", unitPriceCents: 3400, taxTreatment: "EXENTO", priceIncludesIsv: false, stock: 140000, min: 25000 },
    { sku: "EXE-004", name: "Cartón de Huevos 30 und (Exento - Configurable)", category: "Canasta Básica (Exento)", unit: "CRT", unitPriceCents: 13800, taxTreatment: "EXENTO", priceIncludesIsv: false, stock: 28000, min: 10000 },
    { sku: "EXE-005", name: "Leche Fluida Entera Sula 1 L (Exento - Configurable)", category: "Canasta Básica (Exento)", unit: "UND", unitPriceCents: 3600, taxTreatment: "EXENTO", priceIncludesIsv: false, stock: 64000, min: 15000 },

    // Bebidas alcohólicas y cigarrillos (ISV 18%)
    { sku: "BEB-001", name: "Cerveza Salva Vida Caja 24 Latas", category: "Bebidas Alcohólicas (18 %)", unit: "CAJ", unitPriceCents: 58000, taxTreatment: "GRAVADO_18", priceIncludesIsv: false, stock: 42000, min: 10000 },
    { sku: "BEB-002", name: "Cerveza Barena 6-Pack Botella", category: "Bebidas Alcohólicas (18 %)", unit: "PAQ", unitPriceCents: 18500, taxTreatment: "GRAVADO_18", priceIncludesIsv: true, stock: 55000, min: 12000 },
    { sku: "BEB-003", name: "Ron Flor de Caña 7 Años 750 ml", category: "Bebidas Alcohólicas (18 %)", unit: "BOT", unitPriceCents: 49500, taxTreatment: "GRAVADO_18", priceIncludesIsv: false, stock: 18000, min: 6000 },
    { sku: "BEB-004", name: "Aguardiente Yuscarán 750 ml", category: "Bebidas Alcohólicas (18 %)", unit: "BOT", unitPriceCents: 19000, taxTreatment: "GRAVADO_18", priceIncludesIsv: false, stock: 25000, min: 8000 },
    { sku: "CIG-001", name: "Cigarrillos Belmont Cajetilla 20 und", category: "Cigarrillos (18 %)", unit: "CAJ", unitPriceCents: 8200, taxTreatment: "GRAVADO_18", priceIncludesIsv: true, stock: 4000, min: 10000 }, // stock bajo!

    // Ferretería (ISV 15%)
    { sku: "FER-001", name: "Bolsa de Cemento Gris Piedra Azul 42.5 kg", category: "Ferretería", unit: "BOL", unitPriceCents: 23500, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 180000, min: 40000 },
    { sku: "FER-002", name: "Taladro Percutor DeWalt 1/2 pulg 700W", category: "Ferretería", unit: "UND", unitPriceCents: 285000, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 12000, min: 3000 },
    { sku: "FER-003", name: "Esmeriladora Angular 4-1/2 pulg Makita", category: "Ferretería", unit: "UND", unitPriceCents: 195000, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 9000, min: 3000 },
    { sku: "FER-004", name: "Pintura Látex Blanco Mate Galón", category: "Ferretería", unit: "GAL", unitPriceCents: 46000, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 34000, min: 8000 },
    { sku: "FER-005", name: "Clavo de Acero 2.5 pulg (Venta por Libra)", category: "Ferretería", unit: "LB", unitPriceCents: 2800, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 75000, min: 15000 },
    { sku: "FER-006", name: "Juego de Llaves Combinadas 12 Piezas", category: "Ferretería", unit: "JGO", unitPriceCents: 74000, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 16000, min: 4000 },
    { sku: "FER-007", name: "Lámina de Aluzinc Calibre 26 (12 pies)", category: "Ferretería", unit: "LAM", unitPriceCents: 31000, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 80000, min: 20000 },
    { sku: "FER-008", name: "Planta Eléctrica Portátil 3500W", category: "Ferretería", unit: "UND", unitPriceCents: 1120000, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 5000, min: 2000 }, // > L 10,000 demo!
    { sku: "FER-009", name: "Tubo PVC Presión 1/2 pulg x 6 m", category: "Ferretería", unit: "UND", unitPriceCents: 7200, taxTreatment: "GRAVADO_15", priceIncludesIsv: false, stock: 2000, min: 15000 }, // stock bajo!

    // Venta exonerada (con respaldo OCE/Constancia/SAG)
    { sku: "EXO-001", name: "Pupitre Escolar Metálico (Venta Exonerada)", category: "Exonerado", unit: "UND", unitPriceCents: 125000, taxTreatment: "EXONERADO", priceIncludesIsv: false, stock: 40000, min: 5000 },
    { sku: "EXO-002", name: "Bomba de Riego Agrícola 2 HP (Venta Exonerada)", category: "Exonerado", unit: "UND", unitPriceCents: 540000, taxTreatment: "EXONERADO", priceIncludesIsv: false, stock: 8000, min: 2000 },

    // Exportación Tasa Cero (0%)
    { sku: "EXP-001", name: "Lote Café Oro Exportación 46 kg (Tasa Cero)", category: "Exportación (0 %)", unit: "QQ", unitPriceCents: 420000, taxTreatment: "TASA_CERO", priceIncludesIsv: false, stock: 25000, min: 5000 },
  ];

  const products = new Map<string, { id: string; sku: string; name: string; unitPriceCents: number; taxTreatment: string; priceIncludesIsv: boolean }>();
  for (let idx = 0; idx < productSeeds.length; idx += 1) {
    const p = productSeeds[idx]!;
    const created = await prisma.product.create({
      data: {
        sku: p.sku,
        barcode: buildHondurasDemoEan13(idx + 1),
        name: p.name,
        category: p.category,
        unit: p.unit,
        unitPriceCents: p.unitPriceCents,
        unitCostCents: Math.round((p.unitPriceCents * 65) / 100),
        taxTreatment: p.taxTreatment,
        priceIncludesIsv: p.priceIncludesIsv,
        stockMilliUnits: p.stock,
        minStockMilliUnits: p.min,
      },
    });
    products.set(created.sku, created);
  }

  // 5. Clientes realistas
  const custConsumidorFinal = await prisma.customer.create({
    data: {
      customerType: "CONSUMIDOR_FINAL",
      name: "CONSUMIDOR FINAL",
    },
  });

  const custFerreteria = await prisma.customer.create({
    data: {
      customerType: "OBLIGADO_TRIBUTARIO",
      name: "Ferretería El Progreso, S.A. de C.V.",
      rtn: "08019015442211",
      phone: "9988-7766",
      email: "compras@elprogreso.hn",
      address: "Barrio El Centro, Comayagüela, M.D.C.",
      creditLimitCents: 5_000_000,
      creditDays: 30,
    },
  });

  const custSula = await prisma.customer.create({
    data: {
      customerType: "OBLIGADO_TRIBUTARIO",
      name: "Inversiones Comerciales Sula, S. de R.L.",
      rtn: "05019018993322",
      phone: "9876-5432",
      email: "contabilidad@invsula.hn",
      address: "Col. Universidad, San Pedro Sula, Cortés",
      creditLimitCents: 4_000_000,
      creditDays: 15,
    },
  });

  const custRestaurante = await prisma.customer.create({
    data: {
      customerType: "OBLIGADO_TRIBUTARIO",
      name: "Restaurante El Patio Catracho",
      rtn: "08019020554433",
      phone: "9455-1122",
      email: "admin@elpatiocatracho.hn",
      address: "Col. Lomas del Guijarro, Tegucigalpa",
      creditLimitCents: 2_000_000,
      creditDays: 15,
    },
  });

  const custExonerado = await prisma.customer.create({
    data: {
      customerType: "EXONERADO",
      name: "Asociación Educativa Nueva Esperanza",
      rtn: "08019011887766",
      phone: "2239-4410",
      email: "finanzas@nuevaesperanza.org.hn",
      address: "Col. Kennedy, Tegucigalpa, M.D.C.",
      exemptPurchaseOrderNumber: "OCE-2026-00418",
      exoneratedRegistryCertificate: "CRE-SAR-2026-9912",
      creditLimitCents: 3_000_000,
      creditDays: 30,
    },
  });

  const custPersonaAlta = await prisma.customer.create({
    data: {
      customerType: "CONSUMIDOR_FINAL",
      name: "Roberto Alejandro Mejía",
      idType: "DNI",
      idNumber: "0801198804321",
      phone: "9911-2233",
      address: "Residencial Plaza, Tegucigalpa",
    },
  });

  // 6. Sesiones de caja (2 cerradas + 1 abierta actual)
  const closedSession1 = await prisma.cashSession.create({
    data: {
      userId: cajero.id,
      emissionPointId: emissionPoint.id,
      status: "CERRADA",
      openedAt: addDays(prevMonthDate, 0),
      closedAt: addDays(prevMonthDate, 0),
      openingFundCents: 200_000, // L 2,000.00
      expectedCashCents: 468_500,
      countedCashCents: 468_500,
      differenceCents: 0,
      closeStatus: "CUADRADO",
      notes: "Cierre de turno sin novedades",
    },
  });

  const closedSession2 = await prisma.cashSession.create({
    data: {
      userId: supervisor.id,
      emissionPointId: emissionPoint.id,
      status: "CERRADA",
      openedAt: addDays(now, -2),
      closedAt: addDays(now, -2),
      openingFundCents: 250_000,
      expectedCashCents: 512_000,
      countedCashCents: 510_000,
      differenceCents: -2_000,
      closeStatus: "FALTANTE",
      notes: "Diferencia menor de L 20.00 reportada al supervisor",
    },
  });

  const openSession = await prisma.cashSession.create({
    data: {
      userId: cajero.id,
      emissionPointId: emissionPoint.id,
      status: "ABIERTA",
      openedAt: addDays(now, 0),
      openingFundCents: 300_000, // L 3,000.00
      notes: "Turno activo de demostración",
    },
  });

  await prisma.cashMovement.create({
    data: {
      cashSessionId: openSession.id,
      userId: supervisor.id,
      type: "INGRESO",
      amountCents: 50_000,
      reason: "Refuerzo de sencillo para cambio",
      createdAt: now,
    },
  });

  await appendAuditEntry(prisma, {
    eventType: "CASH_SESSION_OPENED",
    entityType: "CashSession",
    entityId: openSession.id,
    payload: { openingFundCents: 300_000, status: "ABIERTA" },
    createdAt: now,
    actorUserId: cajero.id,
    actorName: cajero.name,
  });

  // Helper para emitir facturas históricas consistentes con dominio y bitácora
  let nextFacturaCorrelative = 1;
  async function seedInvoice(opts: {
    issuedAt: Date;
    customer: {
      id: string;
      customerType: string;
      name: string;
      rtn?: string | null;
      idType?: string | null;
      idNumber?: string | null;
      address?: string | null;
      exemptPurchaseOrderNumber?: string | null;
      exoneratedRegistryCertificate?: string | null;
      sagRegistryNumber?: string | null;
    };
    cashSessionId: string | null;
    lines: Array<{ sku: string; quantity: number | string; lineDiscountCents?: number }>;
    payments: Array<{ method: "EFECTIVO" | "TARJETA" | "TRANSFERENCIA" | "CREDITO"; amountCents?: number; reference?: string }>;
    globalDiscountCents?: number;
    cancelReason?: string;
    receivableDueOffsetDays?: number;
    receivablePaidCents?: number;
  }) {
    const calcInput: InvoiceLineInput[] = opts.lines.map((l) => {
      const prod = products.get(l.sku)!;
      return {
        productId: prod.id,
        sku: prod.sku,
        description: prod.name,
        quantity: l.quantity,
        unitPriceCents: prod.unitPriceCents,
        taxTreatment: prod.taxTreatment as InvoiceLineInput["taxTreatment"],
        priceIncludesIsv: prod.priceIncludesIsv,
        lineDiscountCents: l.lineDiscountCents ?? 0,
      };
    });

    const calc = calculateInvoiceTotals(calcInput, opts.globalDiscountCents ?? 0);
    const correlative = nextFacturaCorrelative++;
    const documentNumber = formatDocumentNumber("000", "001", "01", correlative);
    const issueDateHonduras = formatIsoCalendarDate(opts.issuedAt);
    const resolvedPayments = opts.payments.map((p) => ({
      method: p.method,
      amountCents: p.amountCents ?? calc.totals.totalCents,
      reference: p.reference ?? null,
    }));
    const totalPaid = resolvedPayments.reduce((acc, p) => acc + p.amountCents, 0);
    const changeCents = Math.max(0, totalPaid - calc.totals.totalCents);
    const creditCents = resolvedPayments
      .filter((p) => p.method === "CREDITO")
      .reduce((acc, p) => acc + p.amountCents, 0);

    const invoice = await prisma.invoice.create({
      data: {
        documentTypeCode: "01",
        documentNumber,
        correlative,
        status: opts.cancelReason ? "ANULADA" : "EMITIDA",
        issuedAt: opts.issuedAt,
        issueDateHonduras,
        emissionPointId: emissionPoint.id,
        caiAuthorizationId: caiFacturaActiva.id,
        customerId: opts.customer.id,
        cashSessionId: opts.cashSessionId,
        userId: cajero.id,

        issuerRtn: company.rtn,
        issuerLegalName: company.legalName,
        issuerTradeName: company.tradeName,
        issuerHeadquartersAddress: company.headquartersAddress,
        issuerEstablishmentCode: establishment.code,
        issuerEstablishmentAddress: establishment.address,
        issuerEmissionPointCode: emissionPoint.code,
        issuerPhone: company.phone,
        issuerEmail: company.email,
        issuerModality: company.emissionModality,

        caiSnapshot: caiFacturaActiva.cai,
        caiRangeStartFormatted: formatDocumentNumber("000", "001", "01", 1),
        caiRangeEndFormatted: formatDocumentNumber("000", "001", "01", 500),
        caiExpirationDate: caiFacturaActiva.expirationDate,

        customerTypeSnapshot: opts.customer.customerType,
        customerNameSnapshot: opts.customer.name,
        customerRtnSnapshot: opts.customer.rtn ?? null,
        customerIdTypeSnapshot: opts.customer.idType ?? null,
        customerIdNumberSnapshot: opts.customer.idNumber ?? null,
        customerAddressSnapshot: opts.customer.address ?? null,
        exemptPurchaseOrderNumber: opts.customer.exemptPurchaseOrderNumber ?? null,
        exoneratedRegistryCertificate: opts.customer.exoneratedRegistryCertificate ?? null,
        sagRegistryNumber: opts.customer.sagRegistryNumber ?? null,

        currency: "HNL",
        hasElectronicPayment: resolvedPayments.some(
          (p) => p.method === "TARJETA" || p.method === "TRANSFERENCIA",
        ),
        grossAmountCents: calc.totals.grossAmountCents,
        discountsAndRebatesCents: calc.totals.discountsAndRebatesCents,
        subtotalCents: calc.totals.subtotalCents,
        exoneratedAmountCents: calc.totals.exoneratedAmountCents,
        exemptAmountCents: calc.totals.exemptAmountCents,
        zeroRateAmountCents: calc.totals.zeroRateAmountCents,
        taxableBase15Cents: calc.totals.taxableBase15Cents,
        taxableBase18Cents: calc.totals.taxableBase18Cents,
        isv15Cents: calc.totals.isv15Cents,
        isv18Cents: calc.totals.isv18Cents,
        totalTaxCents: calc.totals.totalTaxCents,
        totalCents: calc.totals.totalCents,
        amountInWords: amountInWordsLempiras(calc.totals.totalCents),
        changeCents,
        isCreditSale: creditCents > 0,
        cancelledAt: opts.cancelReason ? addDays(opts.issuedAt, 0) : null,
        cancellationReason: opts.cancelReason ?? null,
        cancelledByUserId: opts.cancelReason ? supervisor.id : null,
        isDemo: true,

        lines: {
          create: calc.lines.map((line) => ({
            productId: line.productId ?? null,
            sku: line.sku ?? null,
            description: line.description,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            taxTreatment: line.taxTreatment,
            priceIncludesIsv: line.priceIncludesIsv,
            lineDiscountCents: line.lineDiscountCents,
            proratedGlobalDiscountCents: line.proratedGlobalDiscountCents,
            netBaseCents: line.netBaseCents,
            lineIsvCents: line.lineIsvCents,
            lineTotalCents: line.lineTotalCents,
          })),
        },
        payments: {
          create: resolvedPayments.map((p) => ({
            cashSessionId: opts.cashSessionId,
            method: p.method,
            amountCents: p.amountCents,
            reference: p.reference,
          })),
        },
      },
      include: { lines: true },
    });

    await appendAuditEntry(prisma, {
      eventType: "INVOICE_ISSUED",
      entityType: "Invoice",
      entityId: invoice.id,
      payload: {
        documentNumber: invoice.documentNumber,
        cai: invoice.caiSnapshot,
        customerName: invoice.customerNameSnapshot,
        totalCents: invoice.totalCents,
      },
      createdAt: opts.issuedAt,
      actorUserId: cajero.id,
      actorName: cajero.name,
    });

    if (opts.cancelReason) {
      await appendAuditEntry(prisma, {
        eventType: "INVOICE_CANCELLED",
        entityType: "Invoice",
        entityId: invoice.id,
        payload: {
          documentNumber: invoice.documentNumber,
          correlativePreserved: true,
          reason: opts.cancelReason,
        },
        createdAt: opts.issuedAt,
        actorUserId: supervisor.id,
        actorName: supervisor.name,
      });
    }

    if (creditCents > 0 && !opts.cancelReason) {
      const dueDate = isoDateOffset(now, opts.receivableDueOffsetDays ?? 15);
      const paid = opts.receivablePaidCents ?? 0;
      const receivable = await prisma.receivable.create({
        data: {
          invoiceId: invoice.id,
          customerId: opts.customer.id,
          originalAmountCents: creditCents,
          paidAmountCents: paid,
          dueDate,
        },
      });
      if (paid > 0) {
        await prisma.receivablePayment.create({
          data: {
            receivableId: receivable.id,
            amountCents: paid,
            method: "TRANSFERENCIA",
            reference: "BAC-TRF-88210",
            paidAt: addDays(now, -3),
            userId: supervisor.id,
          },
        });
      }
    }

    return invoice;
  }

  // 7. Facturas del mes anterior (para reportes históricos y CxC vencida)
  await seedInvoice({
    issuedAt: addDays(prevMonthDate, -3),
    customer: custFerreteria,
    cashSessionId: closedSession1.id,
    lines: [
      { sku: "FER-001", quantity: 10 },
      { sku: "FER-004", quantity: 4 },
    ],
    payments: [{ method: "CREDITO" }],
    receivableDueOffsetDays: -8, // VENCIDA para demo WhatsApp + alerta dashboard!
    receivablePaidCents: 150_000,
  });

  await seedInvoice({
    issuedAt: addDays(prevMonthDate, 0),
    customer: custRestaurante,
    cashSessionId: closedSession1.id,
    lines: [
      { sku: "BEB-001", quantity: 3 },
      { sku: "BEB-003", quantity: 2 },
      { sku: "EXE-001", quantity: 5 },
    ],
    payments: [{ method: "TRANSFERENCIA", reference: "FICOHSA-4491" }],
  });

  await seedInvoice({
    issuedAt: addDays(prevMonthDate, 2),
    customer: custConsumidorFinal,
    cashSessionId: closedSession1.id,
    lines: [
      { sku: "ABA-001", quantity: 2 },
      { sku: "ABA-002", quantity: 2 },
      { sku: "EXE-004", quantity: 1 },
    ],
    payments: [{ method: "EFECTIVO", amountCents: 60_000 }],
  });

  // 8. Facturas del mes actual
  // 8a. Venta con nota de crédito posterior (devolución parcial)
  const invForCreditNote = await seedInvoice({
    issuedAt: addDays(now, -4),
    customer: custSula,
    cashSessionId: closedSession2.id,
    lines: [
      { sku: "FER-002", quantity: 2 },
      { sku: "FER-006", quantity: 2 },
    ],
    payments: [{ method: "CREDITO" }],
    receivableDueOffsetDays: 12,
    receivablePaidCents: 200_000,
  });

  // 8b. Venta a CONSUMIDOR FINAL > L 10,000.00 (cumple art. 11 con nombre + DNI)
  await seedInvoice({
    issuedAt: addDays(now, -2),
    customer: custPersonaAlta,
    cashSessionId: closedSession2.id,
    lines: [{ sku: "FER-008", quantity: 1 }], // L 11,200 + 15% = L 12,880.00!
    payments: [
      { method: "TARJETA", amountCents: 1_000_000, reference: "POS-VISA-7741" },
      { method: "EFECTIVO", amountCents: 300_000 },
    ],
  });

  // 8c. Venta EXONERADA con OCE y Constancia
  await seedInvoice({
    issuedAt: addDays(now, -1),
    customer: custExonerado,
    cashSessionId: closedSession2.id,
    lines: [{ sku: "EXO-001", quantity: 6 }],
    payments: [{ method: "TRANSFERENCIA", reference: "BANPAIS-9012" }],
  });

  // 8d. Factura ANULADA (conserva correlativo #7)
  await seedInvoice({
    issuedAt: addDays(now, -1),
    customer: custFerreteria,
    cashSessionId: closedSession2.id,
    lines: [{ sku: "FER-003", quantity: 1 }],
    payments: [{ method: "EFECTIVO" }],
    cancelReason: "Error en detalle de producto antes de entrega al cliente",
  });

  // 8e. Venta de hoy con mezcla 15%, 18% y exento en turno abierto (con nota de débito)
  const invForDebitNote = await seedInvoice({
    issuedAt: now,
    customer: custRestaurante,
    cashSessionId: openSession.id,
    lines: [
      { sku: "BEB-001", quantity: 2 },
      { sku: "ABA-007", quantity: 6 },
      { sku: "EXE-002", quantity: 4 },
    ],
    payments: [
      { method: "TARJETA", amountCents: 100_000, reference: "POS-MC-2219" },
      { method: "EFECTIVO", amountCents: 150_000 },
    ],
  });

  // 8f. Venta rápida de hoy a consumidor final
  await seedInvoice({
    issuedAt: now,
    customer: custConsumidorFinal,
    cashSessionId: openSession.id,
    lines: [
      { sku: "ABA-002", quantity: 1 },
      { sku: "FER-005", quantity: "1.5" },
      { sku: "BEB-002", quantity: 1 },
    ],
    payments: [{ method: "EFECTIVO", amountCents: 40_000 }],
  });

  // Actualizar siguiente correlativo del CAI activo de facturas
  await prisma.caiAuthorization.update({
    where: { id: caiFacturaActiva.id },
    data: { nextCorrelative: nextFacturaCorrelative },
  });

  // 9. Nota de Crédito vinculada a invForCreditNote (consume correlativo 96 -> queda 97..100 = 4%)
  const cnCalc = calculateInvoiceTotals([
    {
      productId: products.get("FER-006")!.id,
      description: "Devolución 1x Juego de Llaves Combinadas 12 Piezas",
      quantity: 1,
      unitPriceCents: 74_000,
      taxTreatment: "GRAVADO_15",
      priceIncludesIsv: false,
    },
  ]);

  const creditNote = await prisma.creditNote.create({
    data: {
      documentTypeCode: "07",
      documentNumber: formatDocumentNumber("000", "001", "07", 96),
      correlative: 96,
      status: "EMITIDA",
      issuedAt: addDays(now, -2),
      issueDateHonduras: isoDateOffset(now, -2),
      originInvoiceId: invForCreditNote.id,
      originDocumentNumber: invForCreditNote.documentNumber,
      originCai: invForCreditNote.caiSnapshot,
      originIssueDate: invForCreditNote.issueDateHonduras,
      caiAuthorizationId: caiNotaCredito.id,
      caiSnapshot: caiNotaCredito.cai,
      caiRangeStartFormatted: formatDocumentNumber("000", "001", "07", 1),
      caiRangeEndFormatted: formatDocumentNumber("000", "001", "07", 100),
      caiExpirationDate: caiNotaCredito.expirationDate,
      customerNameSnapshot: invForCreditNote.customerNameSnapshot,
      customerRtnSnapshot: invForCreditNote.customerRtnSnapshot,
      receiverName: "Jorge Luis Pineda",
      receiverId: "0501198501234",
      reason: "Devolución de 1 juego de llaves por empaque dañado",
      restockInventory: true,
      subtotalCents: cnCalc.totals.subtotalCents,
      exoneratedAmountCents: cnCalc.totals.exoneratedAmountCents,
      exemptAmountCents: cnCalc.totals.exemptAmountCents,
      zeroRateAmountCents: cnCalc.totals.zeroRateAmountCents,
      taxableBase15Cents: cnCalc.totals.taxableBase15Cents,
      taxableBase18Cents: cnCalc.totals.taxableBase18Cents,
      isv15Cents: cnCalc.totals.isv15Cents,
      isv18Cents: cnCalc.totals.isv18Cents,
      totalTaxCents: cnCalc.totals.totalTaxCents,
      totalCents: cnCalc.totals.totalCents,
      amountInWords: amountInWordsLempiras(cnCalc.totals.totalCents),
      userId: supervisor.id,
      isDemo: true,
      lines: {
        create: cnCalc.lines.map((l) => ({
          productId: l.productId ?? null,
          description: l.description,
          quantity: l.quantity,
          unitPriceCents: l.unitPriceCents,
          taxTreatment: l.taxTreatment,
          priceIncludesIsv: l.priceIncludesIsv,
          netBaseCents: l.netBaseCents,
          lineIsvCents: l.lineIsvCents,
          lineTotalCents: l.lineTotalCents,
        })),
      },
    },
  });

  await prisma.caiAuthorization.update({
    where: { id: caiNotaCredito.id },
    data: { nextCorrelative: 97 },
  });

  await appendAuditEntry(prisma, {
    eventType: "CREDIT_NOTE_ISSUED",
    entityType: "CreditNote",
    entityId: creditNote.id,
    payload: {
      documentNumber: creditNote.documentNumber,
      originDocumentNumber: creditNote.originDocumentNumber,
      totalCents: creditNote.totalCents,
      reason: creditNote.reason,
    },
    createdAt: addDays(now, -2),
    actorUserId: supervisor.id,
    actorName: supervisor.name,
  });

  // 10. Nota de Débito vinculada a invForDebitNote (consume correlativo 83 -> 84)
  const dnCalc = calculateInvoiceTotals([
    {
      description: "Cargo adicional por flete urgente en zona urbana",
      quantity: 1,
      unitPriceCents: 25_000,
      taxTreatment: "GRAVADO_15",
      priceIncludesIsv: false,
    },
  ]);

  const debitNote = await prisma.debitNote.create({
    data: {
      documentTypeCode: "08",
      documentNumber: formatDocumentNumber("000", "001", "08", 83),
      correlative: 83,
      status: "EMITIDA",
      issuedAt: now,
      issueDateHonduras: formatIsoCalendarDate(now),
      originInvoiceId: invForDebitNote.id,
      originDocumentNumber: invForDebitNote.documentNumber,
      originCai: invForDebitNote.caiSnapshot,
      originIssueDate: invForDebitNote.issueDateHonduras,
      caiAuthorizationId: caiNotaDebito.id,
      caiSnapshot: caiNotaDebito.cai,
      caiRangeStartFormatted: formatDocumentNumber("000", "001", "08", 1),
      caiRangeEndFormatted: formatDocumentNumber("000", "001", "08", 100),
      caiExpirationDate: caiNotaDebito.expirationDate,
      customerNameSnapshot: invForDebitNote.customerNameSnapshot,
      customerRtnSnapshot: invForDebitNote.customerRtnSnapshot,
      reason: "Ajuste posterior por entrega exprés solicitada por cliente",
      subtotalCents: dnCalc.totals.subtotalCents,
      exoneratedAmountCents: dnCalc.totals.exoneratedAmountCents,
      exemptAmountCents: dnCalc.totals.exemptAmountCents,
      zeroRateAmountCents: dnCalc.totals.zeroRateAmountCents,
      taxableBase15Cents: dnCalc.totals.taxableBase15Cents,
      taxableBase18Cents: dnCalc.totals.taxableBase18Cents,
      isv15Cents: dnCalc.totals.isv15Cents,
      isv18Cents: dnCalc.totals.isv18Cents,
      totalTaxCents: dnCalc.totals.totalTaxCents,
      totalCents: dnCalc.totals.totalCents,
      amountInWords: amountInWordsLempiras(dnCalc.totals.totalCents),
      userId: supervisor.id,
      isDemo: true,
      lines: {
        create: dnCalc.lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPriceCents: l.unitPriceCents,
          taxTreatment: l.taxTreatment,
          priceIncludesIsv: l.priceIncludesIsv,
          netBaseCents: l.netBaseCents,
          lineIsvCents: l.lineIsvCents,
          lineTotalCents: l.lineTotalCents,
        })),
      },
    },
  });

  await prisma.caiAuthorization.update({
    where: { id: caiNotaDebito.id },
    data: { nextCorrelative: 84 },
  });

  await appendAuditEntry(prisma, {
    eventType: "DEBIT_NOTE_ISSUED",
    entityType: "DebitNote",
    entityId: debitNote.id,
    payload: {
      documentNumber: debitNote.documentNumber,
      originDocumentNumber: debitNote.originDocumentNumber,
      totalCents: debitNote.totalCents,
      reason: debitNote.reason,
    },
    createdAt: now,
    actorUserId: supervisor.id,
    actorName: supervisor.name,
  });

  // 11. Proveedores y Compras locales para apoyo DMC 527-52
  const sup1 = await prisma.supplier.create({
    data: {
      rtn: "08019001223344",
      name: "Cervecería y Bebidas del Norte, S.A.",
      phone: "2550-1200",
    },
  });
  const sup2 = await prisma.supplier.create({
    data: {
      rtn: "08019004556677",
      name: "Cementos y Materiales de Honduras, S.A.",
      phone: "2232-8800",
    },
  });
  const sup3 = await prisma.supplier.create({
    data: {
      rtn: "05019007889900",
      name: "Distribuidora Mayorista de Granos, S. de R.L.",
      phone: "2552-3100",
    },
  });
  const sup4 = await prisma.supplier.create({
    data: {
      rtn: "08019009112233",
      name: "Servicios Eléctricos y Mantenimiento Tegus",
      phone: "2239-9900",
    },
  });

  const purchaseSeeds = [
    {
      supplierId: sup1.id,
      documentClass: "FA",
      cai: "4A11BC-22DE33-44FA55-66BC77-88DE99-1A",
      documentNumber: "001-007-01-00014502",
      issueDate: isoDateOffset(now, -5),
      accountingDate: isoDateOffset(now, -5),
      exempt: 0,
      exonerated: 0,
      base15: 180_000,
      base18: 420_000,
      cost: 600_000,
      expense: 0,
      nonDed: 0,
      notes: "Abastecimiento mensual de bebidas y refrescos",
    },
    {
      supplierId: sup2.id,
      documentClass: "FA",
      cai: "5B22CD-33EF44-55AB66-77CD88-99EF00-2B",
      documentNumber: "000-002-01-00089211",
      issueDate: isoDateOffset(now, -3),
      accountingDate: isoDateOffset(now, -3),
      exempt: 0,
      exonerated: 0,
      base15: 950_000,
      base18: 0,
      cost: 950_000,
      expense: 0,
      nonDed: 0,
      notes: "Compra de cemento y láminas de ferretería",
    },
    {
      supplierId: sup3.id,
      documentClass: "FA",
      cai: "6C33DE-44FA55-66BC77-88DE99-00FA11-3C",
      documentNumber: "002-001-01-00003349",
      issueDate: isoDateOffset(now, -2),
      accountingDate: isoDateOffset(now, -2),
      exempt: 310_000,
      exonerated: 0,
      base15: 45_000,
      base18: 0,
      cost: 355_000,
      expense: 0,
      nonDed: 0,
      notes: "Granos básicos exentos y abarrotes",
    },
    {
      supplierId: sup4.id,
      documentClass: "OC",
      cai: null,
      documentNumber: "REC-SERV-2026-019",
      issueDate: isoDateOffset(now, -1),
      accountingDate: isoDateOffset(now, -1),
      exempt: 0,
      exonerated: 0,
      base15: 65_000,
      base18: 0,
      cost: 0,
      expense: 65_000,
      nonDed: 0,
      notes: "Mantenimiento preventivo de bodega",
    },
    {
      supplierId: sup2.id,
      documentClass: "FA",
      cai: "5B22CD-33EF44-55AB66-77CD88-99EF00-2B",
      documentNumber: "000-002-01-00088010",
      issueDate: formatIsoCalendarDate(prevMonthDate),
      accountingDate: formatIsoCalendarDate(prevMonthDate),
      exempt: 0,
      exonerated: 0,
      base15: 720_000,
      base18: 0,
      cost: 720_000,
      expense: 0,
      nonDed: 0,
      notes: "Compra del mes anterior para histórico DMC",
    },
  ];

  const createdPurchases: Array<{
    id: string;
    supplierId: string;
    documentNumber: string;
    issueDate: string;
    totalCents: number;
    notes: string | null;
  }> = [];

  for (const ps of purchaseSeeds) {
    const isv15 = calculateIsvForBase(ps.base15, 15);
    const isv18 = calculateIsvForBase(ps.base18, 18);
    const total = ps.exempt + ps.exonerated + ps.base15 + ps.base18 + isv15 + isv18;
    const created = await prisma.purchase.create({
      data: {
        supplierId: ps.supplierId,
        documentClass: ps.documentClass,
        cai: ps.cai,
        documentNumber: ps.documentNumber,
        issueDate: ps.issueDate,
        accountingDate: ps.accountingDate,
        exemptAmountCents: ps.exempt,
        exoneratedAmountCents: ps.exonerated,
        taxableBase15Cents: ps.base15,
        taxableBase18Cents: ps.base18,
        isv15Cents: isv15,
        isv18Cents: isv18,
        totalCents: total,
        costAmountCents: ps.cost,
        expenseAmountCents: ps.expense,
        nonDeductibleAmountCents: ps.nonDed,
        notes: ps.notes,
        userId: admin.id,
      },
    });
    createdPurchases.push({
      id: created.id,
      supplierId: created.supplierId,
      documentNumber: created.documentNumber,
      issueDate: created.issueDate,
      totalCents: created.totalCents,
      notes: created.notes,
    });
    await appendAuditEntry(prisma, {
      eventType: "PURCHASE_RECORDED",
      entityType: "Purchase",
      entityId: created.id,
      payload: {
        documentClass: created.documentClass,
        documentNumber: created.documentNumber,
        totalCents: created.totalCents,
      },
      createdAt: now,
      actorUserId: admin.id,
      actorName: admin.name,
    });
  }

  // 12. Cuentas por pagar a proveedores (vencida, por vencer parcial, pendiente y pagada)
  const payableSpecs = [
    {
      purchase: createdPurchases[4]!, // Cementos mes anterior -> VENCIDA con abono parcial
      dueDate: isoDateOffset(now, -6),
      paidCents: 300_000,
      paymentMethod: "TRANSFERENCIA",
      paymentRef: "BAC-PROV-4401",
    },
    {
      purchase: createdPurchases[0]!, // Cervecería -> PARCIAL por vencer en 5 días
      dueDate: isoDateOffset(now, 5),
      paidCents: 250_000,
      paymentMethod: "TRANSFERENCIA",
      paymentRef: "FICOHSA-PROV-8812",
    },
    {
      purchase: createdPurchases[2]!, // Mayorista Granos -> PENDIENTE vence en 18 días
      dueDate: isoDateOffset(now, 18),
      paidCents: 0,
      paymentMethod: null,
      paymentRef: null,
    },
    {
      purchase: createdPurchases[3]!, // Servicios Eléctricos -> PAGADA completa
      dueDate: isoDateOffset(now, 10),
      paidCents: createdPurchases[3]!.totalCents,
      paymentMethod: "CHEQUE",
      paymentRef: "CHQ-00142",
    },
  ];

  for (const spec of payableSpecs) {
    const payable = await prisma.payable.create({
      data: {
        purchaseId: spec.purchase.id,
        supplierId: spec.purchase.supplierId,
        documentReference: spec.purchase.documentNumber,
        description: spec.purchase.notes,
        originalAmountCents: spec.purchase.totalCents,
        paidAmountCents: spec.paidCents,
        issueDate: spec.purchase.issueDate,
        dueDate: spec.dueDate,
      },
    });

    await appendAuditEntry(prisma, {
      eventType: "PAYABLE_CREATED",
      entityType: "Payable",
      entityId: payable.id,
      payload: {
        documentReference: payable.documentReference,
        originalAmountCents: payable.originalAmountCents,
        dueDate: payable.dueDate,
      },
      createdAt: now,
      actorUserId: admin.id,
      actorName: admin.name,
    });

    if (spec.paidCents > 0 && spec.paymentMethod) {
      await prisma.payablePayment.create({
        data: {
          payableId: payable.id,
          amountCents: spec.paidCents,
          method: spec.paymentMethod,
          reference: spec.paymentRef,
          paidAt: addDays(now, -1),
          userId: admin.id,
        },
      });

      await appendAuditEntry(prisma, {
        eventType: "PAYABLE_PAYMENT_RECORDED",
        entityType: "Payable",
        entityId: payable.id,
        payload: {
          documentReference: payable.documentReference,
          amountCents: spec.paidCents,
          method: spec.paymentMethod,
        },
        createdAt: now,
        actorUserId: admin.id,
        actorName: admin.name,
      });
    }
  }

  // 13. Cuentas por pagar AL CRÉDITO (con plan de cuotas, progreso y control de vencimiento)
  const supEquip = await prisma.supplier.create({
    data: {
      rtn: "08019012445566",
      name: "Equipos Industriales de Honduras, S.A.",
      phone: "2235-7100",
    },
  });
  const supTech = await prisma.supplier.create({
    data: {
      rtn: "05019014778899",
      name: "Tecnología y Puntos de Venta Centroamérica",
      phone: "2553-8900",
    },
  });

  const creditPayableSeeds = [
    {
      supplierId: supEquip.id,
      documentReference: "CRED-EST-2026-001",
      description: "Financiamiento de estanterías metálicas y carretillas (6 cuotas mensuales)",
      originalAmountCents: 4_800_000, // L 48,000.00 -> 6 cuotas de L 8,000.00
      installmentCount: 6,
      frequency: "MENSUAL" as const,
      interestRateBps: 1200, // 12.00%
      issueDate: isoDateOffset(now, -68),
      firstDueDate: isoDateOffset(now, -39), // Cuota 1 hace 39d (pagada), Cuota 2 hace ~9d (VENCIDA!)
      paidPayments: [
        { amountCents: 800_000, method: "TRANSFERENCIA", ref: "BAC-CRED-101", daysAgo: 38 },
      ],
    },
    {
      supplierId: sup2.id,
      documentReference: "CRED-MAT-2026-014",
      description: "Línea de crédito de materiales de construcción (4 cuotas quincenales)",
      originalAmountCents: 3_000_000, // L 30,000.00 -> 4 cuotas de L 7,500.00
      installmentCount: 4,
      frequency: "QUINCENAL" as const,
      interestRateBps: 0,
      issueDate: isoDateOffset(now, -45),
      firstDueDate: isoDateOffset(now, -39), // Cuotas 1, 2, 3 pagadas (75%), Cuota 4 vence en +6 días!
      paidPayments: [
        { amountCents: 750_000, method: "TRANSFERENCIA", ref: "FIC-CRED-201", daysAgo: 39 },
        { amountCents: 750_000, method: "TRANSFERENCIA", ref: "FIC-CRED-202", daysAgo: 24 },
        { amountCents: 750_000, method: "CHEQUE", ref: "CHQ-00151", daysAgo: 9 },
      ],
    },
    {
      supplierId: supTech.id,
      documentReference: "CRED-POS-2026-008",
      description: "Crédito impresoras térmicas 80 mm y lectores de código (3 cuotas mensuales)",
      originalAmountCents: 1_200_000, // L 12,000.00 -> 3/3 pagadas (100% PAGADA)
      installmentCount: 3,
      frequency: "MENSUAL" as const,
      interestRateBps: 0,
      issueDate: isoDateOffset(now, -95),
      firstDueDate: isoDateOffset(now, -65),
      paidPayments: [
        { amountCents: 400_000, method: "TRANSFERENCIA", ref: "BAC-POS-301", daysAgo: 65 },
        { amountCents: 400_000, method: "TRANSFERENCIA", ref: "BAC-POS-302", daysAgo: 35 },
        { amountCents: 400_000, method: "TRANSFERENCIA", ref: "BAC-POS-303", daysAgo: 5 },
      ],
    },
  ];

  for (const cp of creditPayableSeeds) {
    let schedule = generateInstallmentSchedule({
      totalAmountCents: cp.originalAmountCents,
      installmentCount: cp.installmentCount,
      firstDueDate: cp.firstDueDate,
      frequency: cp.frequency,
    });
    const finalDueDate = schedule[schedule.length - 1]!.dueDate;
    let totalPaid = 0;

    for (const p of cp.paidPayments) {
      const allocs = allocatePaymentToInstallments(schedule, p.amountCents);
      schedule = schedule.map((inst) => {
        const hit = allocs.find((a) => a.installmentNumber === inst.installmentNumber);
        return hit ? { ...inst, paidAmountCents: hit.newPaidAmountCents } : inst;
      });
      totalPaid += p.amountCents;
    }

    const creditPayable = await prisma.payable.create({
      data: {
        supplierId: cp.supplierId,
        payableType: "CREDITO",
        documentReference: cp.documentReference,
        description: cp.description,
        originalAmountCents: cp.originalAmountCents,
        paidAmountCents: totalPaid,
        installmentCount: cp.installmentCount,
        installmentFrequency: cp.frequency,
        interestRateBps: cp.interestRateBps,
        issueDate: cp.issueDate,
        dueDate: finalDueDate,
        installments: {
          create: schedule.map((inst) => ({
            installmentNumber: inst.installmentNumber,
            dueDate: inst.dueDate,
            amountCents: inst.amountCents,
            paidAmountCents: inst.paidAmountCents,
          })),
        },
        payments: {
          create: cp.paidPayments.map((p) => ({
            amountCents: p.amountCents,
            method: p.method,
            reference: p.ref,
            paidAt: addDays(now, -p.daysAgo),
            userId: admin.id,
          })),
        },
      },
    });

    await appendAuditEntry(prisma, {
      eventType: "PAYABLE_CREATED",
      entityType: "Payable",
      entityId: creditPayable.id,
      payload: {
        payableType: "CREDITO",
        documentReference: creditPayable.documentReference,
        originalAmountCents: creditPayable.originalAmountCents,
        installmentCount: creditPayable.installmentCount,
        dueDate: creditPayable.dueDate,
      },
      createdAt: now,
      actorUserId: admin.id,
      actorName: admin.name,
    });
  }

  // 14. Registro Auxiliar de Activos Fijos (Reglamento Depreciación SAR Honduras + NIIF PYMES Sec. 17)
  const fixedAssetSeeds: Array<{
    assetCode: string;
    name: string;
    category: FixedAssetCategoryCode;
    location: string;
    serialNumber?: string;
    supplierName: string;
    invoiceReference: string;
    acquisitionDate: string;
    costCents: number;
    status: "ACTIVO" | "DADO_DE_BAJA";
    disposalDate?: string;
    disposalReason?: string;
    disposalAmountCents?: number;
  }> = [
    {
      assetCode: "AF-EDIF-001",
      name: "Bodega principal y mejoras de local comercial",
      category: "EDIFICIO",
      location: "Casa Matriz Tegucigalpa",
      supplierName: "Constructora del Centro, S.A.",
      invoiceReference: "001-002-01-00004120",
      acquisitionDate: isoDateOffset(now, -730), // hace 2 años
      costCents: 68_000_000, // L 680,000.00
      status: "ACTIVO",
    },
    {
      assetCode: "AF-VEH-001",
      name: "Pick-up de reparto Toyota Hilux 4x2",
      category: "VEHICULO",
      location: "Flota Tegucigalpa",
      serialNumber: "VIN-HN88451209",
      supplierName: "Corporación Flores, S.A.",
      invoiceReference: "000-003-01-00091204",
      acquisitionDate: isoDateOffset(now, -545), // hace ~18 meses
      costCents: 52_000_000, // L 520,000.00
      status: "ACTIVO",
    },
    {
      assetCode: "AF-MAQ-001",
      name: "Montacargas eléctrico y estanterías industriales",
      category: "MAQUINARIA",
      location: "Bodega Central",
      serialNumber: "MT-2025-4410",
      supplierName: "Equipos Industriales de Honduras, S.A.",
      invoiceReference: "CRED-EST-2026-001",
      acquisitionDate: isoDateOffset(now, -365), // hace 1 año
      costCents: 18_500_000, // L 185,000.00
      status: "ACTIVO",
    },
    {
      assetCode: "AF-MOB-001",
      name: "Mobiliario de oficina, escritorios y mostradores",
      category: "MOBILIARIO",
      location: "Sala de Ventas y Administración",
      supplierName: "Muebles y Diseño Catracho",
      invoiceReference: "000-001-01-00002819",
      acquisitionDate: isoDateOffset(now, -455), // hace ~15 meses
      costCents: 9_200_000, // L 92,000.00
      status: "ACTIVO",
    },
    {
      assetCode: "AF-COMP-001",
      name: "3 Estaciones POS, servidor e impresoras térmicas 80 mm",
      category: "COMPUTO",
      location: "Cajas 001 y Oficina",
      serialNumber: "SRV-ARIA-2026",
      supplierName: "Tecnología y Puntos de Venta Centroamérica",
      invoiceReference: "CRED-POS-2026-008",
      acquisitionDate: isoDateOffset(now, -180), // hace 6 meses
      costCents: 7_800_000, // L 78,000.00
      status: "ACTIVO",
    },
    {
      assetCode: "AF-COMP-002",
      name: "Computadora contable Dell OptiPlex (vida útil cumplida)",
      category: "COMPUTO",
      location: "Contabilidad",
      serialNumber: "DL-OPT-2021-88",
      supplierName: "Soluciones Informáticas HN",
      invoiceReference: "001-001-01-00011022",
      acquisitionDate: isoDateOffset(now, -1825), // hace 5 años -> 100% depreciado al 1% residual!
      costCents: 2_400_000, // L 24,000.00
      status: "ACTIVO",
    },
    {
      assetCode: "AF-HER-001",
      name: "Planta eléctrica auxiliar anterior (reemplazada)",
      category: "HERRAMIENTAS",
      location: "Bodega Central",
      supplierName: "Ferretería Industrial",
      invoiceReference: "000-002-01-00008812",
      acquisitionDate: isoDateOffset(now, -900),
      costCents: 3_500_000, // L 35,000.00
      status: "DADO_DE_BAJA",
      disposalDate: isoDateOffset(now, -60),
      disposalReason: "Obsolescencia técnica y venta como chatarra",
      disposalAmountCents: 500_000,
    },
  ];

  for (const fa of fixedAssetSeeds) {
    const policy = FIXED_ASSET_CATEGORIES[fa.category];
    const residualValueCents = calculateDefaultResidualCents(fa.costCents, fa.category);
    const created = await prisma.fixedAsset.create({
      data: {
        assetCode: fa.assetCode,
        name: fa.name,
        category: fa.category,
        location: fa.location,
        serialNumber: fa.serialNumber ?? null,
        supplierName: fa.supplierName,
        invoiceReference: fa.invoiceReference,
        acquisitionDate: fa.acquisitionDate,
        acquisitionCostCents: fa.costCents,
        residualValueCents,
        usefulLifeYears: policy.defaultUsefulLifeYears,
        depreciationMethod: "LINEA_RECTA",
        status: fa.status,
        disposalDate: fa.disposalDate ?? null,
        disposalReason: fa.disposalReason ?? null,
        disposalAmountCents: fa.disposalAmountCents ?? null,
        userId: admin.id,
      },
    });

    await appendAuditEntry(prisma, {
      eventType: "FIXED_ASSET_CREATED",
      entityType: "FixedAsset",
      entityId: created.id,
      payload: {
        assetCode: created.assetCode,
        category: created.category,
        acquisitionCostCents: created.acquisitionCostCents,
        usefulLifeYears: created.usefulLifeYears,
      },
      createdAt: now,
      actorUserId: admin.id,
      actorName: admin.name,
    });
  }

  // 15. Gestión de Bancos (Cuentas bancarias 1102, movimientos, traspasos y conciliación)
  const openingBankDate = isoDateOffset(now, -45);
  const [bankBac, bankFicohsa, bankBanpais] = await Promise.all([
    prisma.bankAccount.create({
      data: {
        accountCode: "1102-01",
        bankName: "BAC Credomatic",
        accountName: "Cuenta de Cheques Operativa",
        accountNumber: "7412-0088-91",
        accountType: "CHEQUES",
        currency: "HNL",
        openingBalanceCents: 24_000_000, // L 240,000.00
        openingDate: openingBankDate,
        isDefault: true,
        isActive: true,
        notes: "Cuenta principal para cobros POS, transferencias ACH y pago a proveedores.",
      },
    }),
    prisma.bankAccount.create({
      data: {
        accountCode: "1102-02",
        bankName: "Banco Ficohsa",
        accountName: "Cuenta de Ahorro Reserva Fiscal",
        accountNumber: "2000-1145-77",
        accountType: "AHORRO",
        currency: "HNL",
        openingBalanceCents: 13_500_000, // L 135,000.00
        openingDate: openingBankDate,
        isDefault: false,
        isActive: true,
        notes: "Reserva de liquidez para declaración ISV, ISR y pagos a cuenta SAR.",
      },
    }),
    prisma.bankAccount.create({
      data: {
        accountCode: "1102-03",
        bankName: "Banpaís",
        accountName: "Cuenta Planilla y Servicios",
        accountNumber: "01-552-004120-8",
        accountType: "PLANILLA",
        currency: "HNL",
        openingBalanceCents: 6_800_000, // L 68,000.00
        openingDate: openingBankDate,
        isDefault: false,
        isActive: true,
        notes: "Dispersión de planilla, aportes IHSS/RAP y servicios generales.",
      },
    }),
  ]);

  for (const acc of [bankBac, bankFicohsa, bankBanpais]) {
    await appendAuditEntry(prisma, {
      eventType: "BANK_ACCOUNT_CREATED",
      entityType: "BankAccount",
      entityId: acc.id,
      payload: {
        accountCode: acc.accountCode,
        bankName: acc.bankName,
        accountNumber: acc.accountNumber,
        openingBalanceCents: acc.openingBalanceCents,
      },
      createdAt: now,
      actorUserId: admin.id,
      actorName: admin.name,
    });
  }

  const bankTxSeeds: Array<{
    bankAccountId: string;
    daysAgo: number;
    direction: BankTransactionDirection;
    category: BankTransactionCategory;
    paymentInstrument: BankPaymentInstrument;
    reference: string;
    counterparty: string;
    description: string;
    amountCents: number;
    isReconciled: boolean;
    transferGroupId?: string;
  }> = [
    // BAC Credomatic (1102-01)
    {
      bankAccountId: bankBac.id,
      daysAgo: 28,
      direction: "INGRESO",
      category: "DEPOSITO_CAJA",
      paymentInstrument: "DEPOSITO",
      reference: "DEP-BAC-4410",
      counterparty: "Caja Principal 001",
      description: "Depósito de cierre semanal de efectivo en caja",
      amountCents: 6_500_000, // L 65,000.00
      isReconciled: true,
    },
    {
      bankAccountId: bankBac.id,
      daysAgo: 22,
      direction: "INGRESO",
      category: "LIQUIDACION_POS",
      paymentInstrument: "TARJETA_POS",
      reference: "LOTE-POS-1108",
      counterparty: "Red BAC POS",
      description: "Liquidación de lotes de ventas con tarjeta débito/crédito",
      amountCents: 4_850_000, // L 48,500.00
      isReconciled: true,
    },
    {
      bankAccountId: bankBac.id,
      daysAgo: 18,
      direction: "EGRESO",
      category: "PAGO_PROVEEDOR",
      paymentInstrument: "CHEQUE",
      reference: "CHQ-001401",
      counterparty: "Distribuidora Mayorista del Norte, S.A.",
      description: "Cancelación parcial mercadería ferretera",
      amountCents: 3_800_000, // L 38,000.00
      isReconciled: true,
    },
    {
      bankAccountId: bankBac.id,
      daysAgo: 15,
      direction: "EGRESO",
      category: "PAGO_IMPUESTOS_SAR",
      paymentInstrument: "TRANSFERENCIA",
      reference: "SAR-ISV-202611",
      counterparty: "Servicio de Administración de Rentas (SAR)",
      description: "Pago declaración mensual ISV (Formulario SAR-222)",
      amountCents: 1_920_000, // L 19,200.00
      isReconciled: true,
    },
    {
      bankAccountId: bankBac.id,
      daysAgo: 12,
      direction: "EGRESO",
      category: "TRANSFERENCIA_SALIDA",
      paymentInstrument: "TRANSFERENCIA",
      reference: "TRF-INT-2026-01",
      counterparty: "Banco Ficohsa (1102-02)",
      description: "Traspaso interno para provisión fiscal trimestral",
      amountCents: 3_000_000, // L 30,000.00
      isReconciled: true,
      transferGroupId: "SEED-TRF-001",
    },
    {
      bankAccountId: bankBac.id,
      daysAgo: 8,
      direction: "EGRESO",
      category: "COMISION_BANCARIA",
      paymentInstrument: "NOTA_DEBITO_BANCARIA",
      reference: "ND-BAC-9902",
      counterparty: "BAC Credomatic",
      description: "Comisión mensual banca en línea y manejo de chequera",
      amountCents: 65_000, // L 650.00
      isReconciled: true,
    },
    {
      bankAccountId: bankBac.id,
      daysAgo: 2,
      direction: "INGRESO",
      category: "COBRO_CLIENTE",
      paymentInstrument: "TRANSFERENCIA",
      reference: "ACH-88219",
      counterparty: "Ferretería El Progreso, S.A.",
      description: "Abono por transferencia ACH (en tránsito bancario)",
      amountCents: 1_750_000, // L 17,500.00
      isReconciled: false,
    },
    {
      bankAccountId: bankBac.id,
      daysAgo: 1,
      direction: "EGRESO",
      category: "PAGO_PROVEEDOR",
      paymentInstrument: "CHEQUE",
      reference: "CHQ-001402",
      counterparty: "Alimentos y Bebidas Atlántida",
      description: "Cheque emitido en circulación pendiente de cobro",
      amountCents: 1_450_000, // L 14,500.00
      isReconciled: false,
    },

    // Banco Ficohsa (1102-02)
    {
      bankAccountId: bankFicohsa.id,
      daysAgo: 12,
      direction: "INGRESO",
      category: "TRANSFERENCIA_ENTRADA",
      paymentInstrument: "TRANSFERENCIA",
      reference: "TRF-INT-2026-01",
      counterparty: "BAC Credomatic (1102-01)",
      description: "Traspaso interno recibido para provisión fiscal trimestral",
      amountCents: 3_000_000, // L 30,000.00
      isReconciled: true,
      transferGroupId: "SEED-TRF-001",
    },
    {
      bankAccountId: bankFicohsa.id,
      daysAgo: 5,
      direction: "INGRESO",
      category: "INTERES_BANCARIO",
      paymentInstrument: "NOTA_CREDITO_BANCARIA",
      reference: "NC-FIC-1226",
      counterparty: "Banco Ficohsa",
      description: "Intereses ganados cuenta de ahorro empresarial",
      amountCents: 145_000, // L 1,450.00
      isReconciled: true,
    },
    {
      bankAccountId: bankFicohsa.id,
      daysAgo: 1,
      direction: "INGRESO",
      category: "COBRO_CLIENTE",
      paymentInstrument: "TRANSFERENCIA",
      reference: "FIC-44918",
      counterparty: "Restaurante El Mirador",
      description: "Transferencia pendiente de confirmar en estado de cuenta",
      amountCents: 890_000, // L 8,900.00
      isReconciled: false,
    },

    // Banpaís (1102-03)
    {
      bankAccountId: bankBanpais.id,
      daysAgo: 14,
      direction: "EGRESO",
      category: "PAGO_PLANILLA",
      paymentInstrument: "TRANSFERENCIA",
      reference: "PLN-BP-202612-1",
      counterparty: "Personal Casa Matriz / IHSS",
      description: "Pago de planilla quincenal y deducciones patronales",
      amountCents: 2_650_000, // L 26,500.00
      isReconciled: true,
    },
    {
      bankAccountId: bankBanpais.id,
      daysAgo: 10,
      direction: "EGRESO",
      category: "RETIRO_A_CAJA",
      paymentInstrument: "CHEQUE",
      reference: "CHQ-BP-309",
      counterparty: "Caja Chica Casa Matriz",
      description: "Reposición de fondo de caja chica y cambio",
      amountCents: 500_000, // L 5,000.00
      isReconciled: true,
    },
    {
      bankAccountId: bankBanpais.id,
      daysAgo: 6,
      direction: "EGRESO",
      category: "COMISION_BANCARIA",
      paymentInstrument: "NOTA_DEBITO_BANCARIA",
      reference: "ND-BP-512",
      counterparty: "Banpaís",
      description: "Comisión por dispersión electrónica de planilla",
      amountCents: 35_000, // L 350.00
      isReconciled: true,
    },
  ];

  const bacCreatedTxs = [];
  for (const tx of bankTxSeeds) {
    const policy = getBankCategoryPolicy(tx.category);
    const txDate = isoDateOffset(now, -tx.daysAgo);
    const createdTx = await prisma.bankTransaction.create({
      data: {
        bankAccountId: tx.bankAccountId,
        transactionDate: txDate,
        direction: tx.direction,
        category: tx.category,
        paymentInstrument: tx.paymentInstrument,
        reference: tx.reference,
        counterparty: tx.counterparty,
        description: tx.description,
        amountCents: tx.amountCents,
        counterpartAccountCode: policy.counterpartAccountCode,
        isReconciled: tx.isReconciled,
        reconciledDate: tx.isReconciled ? txDate : null,
        status: "ACTIVA",
        transferGroupId: tx.transferGroupId ?? null,
        userId: admin.id,
        createdAt: addDays(now, -tx.daysAgo),
      },
    });
    if (tx.bankAccountId === bankBac.id) {
      bacCreatedTxs.push(createdTx);
    }

    await appendAuditEntry(prisma, {
      eventType: "BANK_TRANSACTION_RECORDED",
      entityType: "BankTransaction",
      entityId: createdTx.id,
      payload: {
        bankAccountId: createdTx.bankAccountId,
        direction: createdTx.direction,
        category: createdTx.category,
        amountCents: createdTx.amountCents,
        reference: createdTx.reference,
      },
      createdAt: addDays(now, -tx.daysAgo),
      actorUserId: admin.id,
      actorName: admin.name,
    });
  }

  // Conciliación histórica cuadrada de BAC Credomatic al corte de hace 7 días
  const reconCutoff = isoDateOffset(now, -7);
  const bacReconDomain = calculateBankReconciliation({
    openingBalanceCents: bankBac.openingBalanceCents,
    transactions: bacCreatedTxs.map((t) => ({
      id: t.id,
      transactionDate: t.transactionDate,
      direction: t.direction as BankTransactionDirection,
      category: t.category as BankTransactionCategory,
      paymentInstrument: t.paymentInstrument as BankPaymentInstrument,
      reference: t.reference,
      counterparty: t.counterparty,
      description: t.description,
      amountCents: t.amountCents,
      counterpartAccountCode: t.counterpartAccountCode,
      isReconciled: t.isReconciled,
      reconciledDate: t.reconciledDate,
      status: "ACTIVA",
      createdAtIso: t.createdAt.toISOString(),
    })),
    // Saldo de estado de cuenta exacto al corte de hace 7 días (= saldo conciliado en libros)
    statementBalanceCents:
      bankBac.openingBalanceCents + 6_500_000 + 4_850_000 - 3_800_000 - 1_920_000 - 3_000_000 - 65_000,
    cutoffDateIso: reconCutoff,
    bankAccountCode: bankBac.accountCode,
  });

  const savedRecon = await prisma.bankReconciliation.create({
    data: {
      bankAccountId: bankBac.id,
      cutoffDate: reconCutoff,
      bookBalanceCents: bacReconDomain.bookBalanceCents,
      statementBalanceCents: bacReconDomain.statementBalanceCents,
      depositsInTransitCents: bacReconDomain.depositsInTransitCents,
      checksInTransitCents: bacReconDomain.checksInTransitCents,
      adjustedBankBalanceCents: bacReconDomain.adjustedBankBalanceCents,
      differenceCents: bacReconDomain.differenceCents,
      status: bacReconDomain.status,
      notes: "Conciliación semanal verificada contra estado de cuenta BAC Credomatic.",
      userId: admin.id,
      createdAt: addDays(now, -7),
    },
  });

  await appendAuditEntry(prisma, {
    eventType: "BANK_RECONCILIATION_SAVED",
    entityType: "BankReconciliation",
    entityId: savedRecon.id,
    payload: {
      bankAccountId: savedRecon.bankAccountId,
      cutoffDate: savedRecon.cutoffDate,
      status: savedRecon.status,
      differenceCents: savedRecon.differenceCents,
    },
    createdAt: addDays(now, -7),
    actorUserId: admin.id,
    actorName: admin.name,
  });

  // 16. Libro Diario — Partidas Contables (NIIF PYMES Honduras)
  const journalYear = now.getUTCFullYear();
  const journalSeeds: Array<{
    seq: number;
    daysAgo: number;
    entryType: JournalEntryType;
    status: JournalEntryStatus;
    reference: string;
    description: string;
    lines: Array<{ accountCode: string; memo: string; debitCents: number; creditCents: number }>;
  }> = [
    {
      seq: 1,
      daysAgo: 20,
      entryType: "DIARIO",
      status: "CONTABILIZADA",
      reference: "POL-SEG-2026",
      description: "Póliza anual de seguro contra incendio y robo de bodega (pagada por anticipado)",
      lines: [
        {
          accountCode: "1106",
          memo: "Seguro anual pagado por anticipado (12 meses)",
          debitCents: 1_800_000, // L 18,000.00
          creditCents: 0,
        },
        {
          accountCode: "1102",
          memo: "Pago póliza desde cuenta operativa BAC",
          debitCents: 0,
          creditCents: 1_800_000,
        },
      ],
    },
    {
      seq: 2,
      daysAgo: 5,
      entryType: "AJUSTE",
      status: "CONTABILIZADA",
      reference: "AJ-SEG-12",
      description: "Amortización mensual de póliza de seguro (1/12 correspondiente al mes)",
      lines: [
        {
          accountCode: "5201",
          memo: "Gasto de seguro devengado en el mes",
          debitCents: 150_000, // L 1,500.00
          creditCents: 0,
        },
        {
          accountCode: "1106",
          memo: "Amortización 1/12 seguro pagado por anticipado",
          debitCents: 0,
          creditCents: 150_000,
        },
      ],
    },
    {
      seq: 3,
      daysAgo: 3,
      entryType: "AJUSTE",
      status: "CONTABILIZADA",
      reference: "PROV-LAB-12",
      description: "Provisión mensual de aguinaldo, décimo cuarto mes y aportes patronales IHSS/RAP",
      lines: [
        {
          accountCode: "5204",
          memo: "Gasto mensual aguinaldo, 14.º mes y cargas sociales",
          debitCents: 890_000, // L 8,900.00
          creditCents: 0,
        },
        {
          accountCode: "2105",
          memo: "Provisión acumulada de obligaciones laborales por pagar",
          debitCents: 0,
          creditCents: 890_000,
        },
      ],
    },
    {
      seq: 4,
      daysAgo: 0,
      entryType: "AJUSTE",
      status: "BORRADOR",
      reference: "BORR-SERV-12",
      description: "Provisión de energía eléctrica y agua potable de cierre de mes (pendiente de aprobar)",
      lines: [
        {
          accountCode: "5205",
          memo: "Estimado factura ENEE y SANAA del mes",
          debitCents: 420_000, // L 4,200.00
          creditCents: 0,
        },
        {
          accountCode: "2101",
          memo: "Servicios públicos acumulados por pagar",
          debitCents: 0,
          creditCents: 420_000,
        },
      ],
    },
  ];

  for (const j of journalSeeds) {
    const validated = validateJournalEntryLines(j.lines);
    const entryDate = isoDateOffset(now, -j.daysAgo);
    const createdAt = addDays(now, -j.daysAgo);
    const entryNumber = formatJournalEntryNumber(journalYear, j.seq);

    const createdEntry = await prisma.journalEntry.create({
      data: {
        entryNumber,
        entryDate,
        entryType: j.entryType,
        status: j.status,
        description: j.description,
        reference: j.reference,
        totalDebitCents: validated.totalDebitCents,
        totalCreditCents: validated.totalCreditCents,
        postedAt: j.status === "CONTABILIZADA" ? createdAt : null,
        userId: admin.id,
        createdAt,
        lines: {
          create: validated.lines.map((l) => ({
            lineNumber: l.lineNumber,
            accountCode: l.accountCode,
            accountName: l.accountName,
            memo: l.memo,
            debitCents: l.debitCents,
            creditCents: l.creditCents,
          })),
        },
      },
    });

    await appendAuditEntry(prisma, {
      eventType: j.status === "CONTABILIZADA" ? "JOURNAL_ENTRY_POSTED" : "JOURNAL_ENTRY_CREATED",
      entityType: "JournalEntry",
      entityId: createdEntry.id,
      payload: {
        entryNumber: createdEntry.entryNumber,
        entryType: createdEntry.entryType,
        status: createdEntry.status,
        totalDebitCents: createdEntry.totalDebitCents,
        totalCreditCents: createdEntry.totalCreditCents,
      },
      createdAt,
      actorUserId: admin.id,
      actorName: admin.name,
    });
  }

  // 17. Módulo de Transporte Terrestre y Flota (Unidades, Mantenimientos, Viajes, Viáticos y Costos)
  const [unitCab, unitTrl, unitCam, unitPkp] = await Promise.all([
    prisma.fleetUnit.create({
      data: {
        unitCode: "CAB-001",
        plateNumber: "AAN-4512",
        unitType: "CABEZAL",
        brand: "Freightliner",
        model: "Cascadia DD15",
        year: 2022,
        vin: "3AKJHHDR8NSLA4512",
        assignedDriver: "José Manuel Mejía",
        fuelType: "DIESEL",
        odometerKm: 148_800,
        maintenanceIntervalKm: 10_000,
        lastMaintenanceKm: 140_000, // Próximo a 150,000 km (faltan 1,200 km -> PROXIMO)
        lastMaintenanceDate: isoDateOffset(now, -25),
        status: "ACTIVA",
        notes: "Unidad principal corredor CA-5 Puerto Cortés — Tegucigalpa — El Amatillo.",
        userId: admin.id,
      },
    }),
    prisma.fleetUnit.create({
      data: {
        unitCode: "TRL-001",
        plateNumber: "RAE-8821",
        unitType: "TRAILER",
        brand: "Utility",
        model: "Furgón Seco 53 pies",
        year: 2021,
        assignedDriver: "José Manuel Mejía",
        fuelType: "NO_APLICA",
        odometerKm: 92_500,
        maintenanceIntervalKm: 15_000,
        lastMaintenanceKm: 75_000, // Vencido por 2,500 km -> EN_MANTENIMIENTO
        lastMaintenanceDate: isoDateOffset(now, -95),
        status: "EN_MANTENIMIENTO",
        notes: "Furgón de carga seca acoplado a CAB-001.",
        userId: admin.id,
      },
    }),
    prisma.fleetUnit.create({
      data: {
        unitCode: "CAM-002",
        plateNumber: "PDI-7290",
        unitType: "CAMION",
        brand: "Hino",
        model: "Serie 500 GH8J",
        year: 2023,
        vin: "JHDFGH8J9PSS7290",
        assignedDriver: "Marco Antonio Reyes",
        fuelType: "DIESEL",
        odometerKm: 64_300,
        maintenanceIntervalKm: 10_000,
        lastMaintenanceKm: 60_000,
        lastMaintenanceDate: isoDateOffset(now, -18),
        status: "ACTIVA",
        notes: "Distribución interurbana zona norte y centro.",
        userId: admin.id,
      },
    }),
    prisma.fleetUnit.create({
      data: {
        unitCode: "PKP-001",
        plateNumber: "HAF-3104",
        unitType: "PICKUP",
        brand: "Toyota",
        model: "Hilux 4x2 Diésel",
        year: 2024,
        assignedDriver: "Luis Fernando Castro",
        fuelType: "DIESEL",
        odometerKm: 31_200,
        maintenanceIntervalKm: 5_000,
        lastMaintenanceKm: 30_000,
        lastMaintenanceDate: isoDateOffset(now, -12),
        status: "ACTIVA",
        notes: "Entregas exprés y auxilio vial de flota.",
        userId: admin.id,
      },
    }),
  ]);

  for (const unit of [unitCab, unitTrl, unitCam, unitPkp]) {
    await appendAuditEntry(prisma, {
      eventType: "FLEET_UNIT_CREATED",
      entityType: "FleetUnit",
      entityId: unit.id,
      payload: {
        unitCode: unit.unitCode,
        plateNumber: unit.plateNumber,
        unitType: unit.unitType,
        odometerKm: unit.odometerKm,
      },
      createdAt: now,
      actorUserId: admin.id,
      actorName: admin.name,
    });
  }

  // Mantenimientos de flota (completados, en proceso y programados)
  const fleetMaints = [
    {
      fleetUnitId: unitCab.id,
      maintenanceType: "PREVENTIVO",
      status: "COMPLETADO",
      scheduledDate: isoDateOffset(now, -25),
      completedDate: isoDateOffset(now, -25),
      odometerKm: 140_000,
      nextDueKm: 150_000,
      workshopName: "Taller Diésel Centroamericano",
      invoiceReference: "000-001-01-00048102",
      partsCostCents: 920_000, // L 9,200.00
      laborCostCents: 360_000, // L 3,600.00
      description: "Servicio preventivo 140k km: aceite 15W-40, filtros diésel/aire, engrase y frenos",
    },
    {
      fleetUnitId: unitCab.id,
      maintenanceType: "LLANTAS",
      status: "PROGRAMADO",
      scheduledDate: isoDateOffset(now, 6),
      completedDate: null,
      odometerKm: 149_500,
      nextDueKm: null,
      workshopName: "Llantas y Servicios del Norte",
      invoiceReference: null,
      partsCostCents: 1_650_000, // L 16,500.00 (presupuestado)
      laborCostCents: 200_000, // L 2,000.00
      description: "Rotación, alineación y reemplazo de 2 llantas de tracción 295/80R22.5",
    },
    {
      fleetUnitId: unitTrl.id,
      maintenanceType: "CORRECTIVO",
      status: "EN_PROCESO",
      scheduledDate: isoDateOffset(now, -2),
      completedDate: null,
      odometerKm: 92_500,
      nextDueKm: 107_500,
      workshopName: "Frenos y Suspensiones Pesadas S.A.",
      invoiceReference: "OT-2026-884",
      partsCostCents: 980_000, // L 9,800.00
      laborCostCents: 440_000, // L 4,400.00
      description: "Cambio de cámaras de freno de aire, zapatas, balineras y revisión de quinta rueda",
    },
    {
      fleetUnitId: unitCam.id,
      maintenanceType: "PREVENTIVO",
      status: "COMPLETADO",
      scheduledDate: isoDateOffset(now, -18),
      completedDate: isoDateOffset(now, -18),
      odometerKm: 60_000,
      nextDueKm: 70_000,
      workshopName: "Servicio Autorizado Hino Honduras",
      invoiceReference: "001-002-01-00019304",
      partsCostCents: 515_000, // L 5,150.00
      laborCostCents: 230_000, // L 2,300.00
      description: "Mantenimiento preventivo 60k km, cambio de fluidos y limpieza de inyectores",
    },
    {
      fleetUnitId: unitPkp.id,
      maintenanceType: "INSPECCION",
      status: "COMPLETADO",
      scheduledDate: isoDateOffset(now, -12),
      completedDate: isoDateOffset(now, -12),
      odometerKm: 30_000,
      nextDueKm: 35_000,
      workshopName: "Centro de Inspección Técnica IHTT",
      invoiceReference: "IHTT-2026-4410",
      partsCostCents: 180_000, // L 1,800.00
      laborCostCents: 140_000, // L 1,400.00
      description: "Revisión físico-mecánica anual, emisión de gases y ajuste de frenos",
    },
  ];

  for (const m of fleetMaints) {
    const totalCostCents = m.partsCostCents + m.laborCostCents;
    const createdM = await prisma.fleetMaintenance.create({
      data: {
        fleetUnitId: m.fleetUnitId,
        maintenanceType: m.maintenanceType,
        status: m.status,
        scheduledDate: m.scheduledDate,
        completedDate: m.completedDate,
        odometerKm: m.odometerKm,
        nextDueKm: m.nextDueKm,
        workshopName: m.workshopName,
        invoiceReference: m.invoiceReference,
        partsCostCents: m.partsCostCents,
        laborCostCents: m.laborCostCents,
        totalCostCents,
        description: m.description,
        userId: supervisor.id,
      },
    });
    await appendAuditEntry(prisma, {
      eventType: "FLEET_MAINTENANCE_CREATED",
      entityType: "FleetMaintenance",
      entityId: createdM.id,
      payload: {
        fleetUnitId: createdM.fleetUnitId,
        maintenanceType: createdM.maintenanceType,
        status: createdM.status,
        totalCostCents: createdM.totalCostCents,
      },
      createdAt: now,
      actorUserId: supervisor.id,
      actorName: supervisor.name,
    });
  }

  // Viajes, combustible, viáticos y costos operativos de ruta
  const fleetTripSeeds = [
    {
      seq: 1,
      fleetUnitId: unitCab.id,
      driverName: "José Manuel Mejía",
      origin: "Puerto Cortés",
      destination: "Tegucigalpa (Bodega Central)",
      daysAgo: 16,
      startKm: 146_600,
      endKm: 147_220, // 620 km ida y vuelta parcial / corredor
      cargoDescription: "Contenedor 40' — Ferretería y materiales de construcción",
      fuelGallonsMilli: 64_500, // 64.50 gal -> ~9.61 km/gal
      fuelCostCents: 632_100, // L 6,321.00
      perDiemCents: 180_000, // L 1,800.00 viáticos
      tollsCents: 112_000, // L 1,120.00 peajes CA-5 + báscula
      otherExpensesCents: 65_000, // L 650.00 carga/custodia
      freightRevenueCents: 3_400_000, // L 34,000.00 flete
    },
    {
      seq: 2,
      fleetUnitId: unitCab.id,
      driverName: "José Manuel Mejía",
      origin: "Tegucigalpa",
      destination: "Frontera El Amatillo / Choluteca",
      daysAgo: 9,
      startKm: 147_220,
      endKm: 147_740, // 520 km ida y vuelta
      cargoDescription: "Mercadería general exportación centroamericana",
      fuelGallonsMilli: 52_000, // 52.00 gal -> 10.00 km/gal
      fuelCostCents: 509_600,
      perDiemCents: 210_000, // L 2,100.00 viáticos (pernocta frontera)
      tollsCents: 84_000,
      otherExpensesCents: 95_000, // trámites aduaneros menores
      freightRevenueCents: 2_950_000,
    },
    {
      seq: 3,
      fleetUnitId: unitCab.id,
      driverName: "José Manuel Mejía",
      origin: "San Pedro Sula",
      destination: "Tegucigalpa",
      daysAgo: 4,
      startKm: 148_260,
      endKm: 148_800, // 540 km
      cargoDescription: "Abarrotes mayoristas y bebidas",
      fuelGallonsMilli: 55_000, // 55.00 gal -> 9.82 km/gal
      fuelCostCents: 539_000,
      perDiemCents: 165_000,
      tollsCents: 96_000,
      otherExpensesCents: 40_000,
      freightRevenueCents: 3_100_000,
    },
    {
      seq: 4,
      fleetUnitId: unitCam.id,
      driverName: "Marco Antonio Reyes",
      origin: "Tegucigalpa",
      destination: "Comayagua — Siguatepeque — La Paz",
      daysAgo: 11,
      startKm: 63_480,
      endKm: 63_890, // 410 km
      cargoDescription: "Ruta comercial distribuidores zona central",
      fuelGallonsMilli: 24_000, // 24.00 gal -> 17.08 km/gal
      fuelCostCents: 235_200,
      perDiemCents: 95_000,
      tollsCents: 44_000,
      otherExpensesCents: 25_000,
      freightRevenueCents: 1_650_000,
    },
    {
      seq: 5,
      fleetUnitId: unitCam.id,
      driverName: "Marco Antonio Reyes",
      origin: "Tegucigalpa",
      destination: "Juticalpa — Catacamas (Olancho)",
      daysAgo: 3,
      startKm: 63_890,
      endKm: 64_300, // 410 km
      cargoDescription: "Suministros ferreteros y abarrotes Olancho",
      fuelGallonsMilli: 25_500, // 25.50 gal -> 16.08 km/gal
      fuelCostCents: 249_900,
      perDiemCents: 135_000,
      tollsCents: 0,
      otherExpensesCents: 35_000,
      freightRevenueCents: 1_850_000,
    },
    {
      seq: 6,
      fleetUnitId: unitPkp.id,
      driverName: "Luis Fernando Castro",
      origin: "Tegucigalpa (Casa Matriz)",
      destination: "Danlí — El Paraíso",
      daysAgo: 2,
      startKm: 30_960,
      endKm: 31_200, // 240 km
      cargoDescription: "Entrega urgente de repuestos y pedidos clientes",
      fuelGallonsMilli: 7_200, // 7.20 gal -> 33.33 km/gal
      fuelCostCents: 70_560,
      perDiemCents: 45_000,
      tollsCents: 0,
      otherExpensesCents: 15_000,
      freightRevenueCents: 680_000,
    },
  ];

  for (const t of fleetTripSeeds) {
    const depDate = isoDateOffset(now, -t.daysAgo);
    const createdTrip = await prisma.fleetTrip.create({
      data: {
        tripCode: formatTripCode(journalYear, t.seq),
        fleetUnitId: t.fleetUnitId,
        driverName: t.driverName,
        origin: t.origin,
        destination: t.destination,
        departureDate: depDate,
        returnDate: isoDateOffset(now, -Math.max(0, t.daysAgo - 1)),
        status: "COMPLETADO",
        startOdometerKm: t.startKm,
        endOdometerKm: t.endKm,
        distanceKm: t.endKm - t.startKm,
        cargoDescription: t.cargoDescription,
        fuelGallonsMilli: t.fuelGallonsMilli,
        fuelCostCents: t.fuelCostCents,
        perDiemCents: t.perDiemCents,
        tollsCents: t.tollsCents,
        otherExpensesCents: t.otherExpensesCents,
        freightRevenueCents: t.freightRevenueCents,
        userId: supervisor.id,
      },
    });
    await appendAuditEntry(prisma, {
      eventType: "FLEET_TRIP_CREATED",
      entityType: "FleetTrip",
      entityId: createdTrip.id,
      payload: {
        tripCode: createdTrip.tripCode,
        fleetUnitId: createdTrip.fleetUnitId,
        distanceKm: createdTrip.distanceKm,
        fuelCostCents: createdTrip.fuelCostCents,
        perDiemCents: createdTrip.perDiemCents,
      },
      createdAt: addDays(now, -t.daysAgo),
      actorUserId: supervisor.id,
      actorName: supervisor.name,
    });
  }

  // Viáticos y gastos operativos adicionales (permisos IHTT, seguros, estiba)
  const fleetExpenseSeeds = [
    {
      fleetUnitId: unitCab.id,
      daysAgo: 14,
      category: "SEGURO_PERMISOS",
      driverName: "José Manuel Mejía",
      reference: "IHTT-PERM-902",
      description: "Renovación permiso de explotación de carga pesada IHTT",
      amountCents: 350_000, // L 3,500.00
      fuelGallonsMilli: 0,
    },
    {
      fleetUnitId: unitCab.id,
      daysAgo: 8,
      category: "VIATICOS",
      driverName: "José Manuel Mejía",
      reference: "VIAT-2026-041",
      description: "Viático extraordinario por espera de descarga en aduana El Amatillo",
      amountCents: 85_000, // L 850.00
      fuelGallonsMilli: 0,
    },
    {
      fleetUnitId: unitCam.id,
      daysAgo: 6,
      category: "CARGA_DESCARGA",
      driverName: "Marco Antonio Reyes",
      reference: "EST-881",
      description: "Cuadrilla de carga y descarga en bodega Siguatepeque",
      amountCents: 60_000, // L 600.00
      fuelGallonsMilli: 0,
    },
    {
      fleetUnitId: unitTrl.id,
      daysAgo: 10,
      category: "SEGURO_PERMISOS",
      driverName: null,
      reference: "POL-RC-8821",
      description: "Cuota mensual seguro de responsabilidad civil y carga furgón TRL-001",
      amountCents: 240_000, // L 2,400.00
      fuelGallonsMilli: 0,
    },
  ];

  for (const exp of fleetExpenseSeeds) {
    const createdExp = await prisma.fleetExpense.create({
      data: {
        fleetUnitId: exp.fleetUnitId,
        expenseDate: isoDateOffset(now, -exp.daysAgo),
        category: exp.category,
        driverName: exp.driverName,
        reference: exp.reference,
        description: exp.description,
        amountCents: exp.amountCents,
        fuelGallonsMilli: exp.fuelGallonsMilli,
        userId: supervisor.id,
      },
    });
    await appendAuditEntry(prisma, {
      eventType: "FLEET_EXPENSE_RECORDED",
      entityType: "FleetExpense",
      entityId: createdExp.id,
      payload: {
        fleetUnitId: createdExp.fleetUnitId,
        category: createdExp.category,
        amountCents: createdExp.amountCents,
      },
      createdAt: addDays(now, -exp.daysAgo),
      actorUserId: supervisor.id,
      actorName: supervisor.name,
    });
  }

  console.log("✔ Seed completado con éxito para Aria (Distribuidora La Ceiba, S. de R.L.).");
}

main()
  .catch((err) => {
    console.error("Error sembrando la base de datos:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
