import { PosWorkspace } from "@/components/pos/pos-workspace";
import { evaluateCaiAuthorization } from "@/domain/sar/cai-authorization";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const now = new Date();
  const [company, emissionPoint, products, customers, openCashSession] = await Promise.all([
    prisma.company.findFirst(),
    prisma.emissionPoint.findFirst({
      where: { isActive: true },
      include: {
        establishment: true,
        caiAuthorizations: {
          where: { documentTypeCode: "01", isActive: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
    prisma.customer.findMany({
      where: { isActive: true },
      orderBy: [{ customerType: "asc" }, { name: "asc" }],
    }),
    prisma.cashSession.findFirst({
      where: { status: "ABIERTA" },
      include: { user: true },
    }),
  ]);

  const activeCai = emissionPoint?.caiAuthorizations[0] ?? null;
  const caiEvaluation = activeCai
    ? evaluateCaiAuthorization(
        {
          id: activeCai.id,
          cai: activeCai.cai,
          establishment: emissionPoint!.establishment.code,
          emissionPoint: emissionPoint!.code,
          documentTypeCode: activeCai.documentTypeCode,
          rangeStart: activeCai.rangeStart,
          rangeEnd: activeCai.rangeEnd,
          nextCorrelative: activeCai.nextCorrelative,
          expirationDate: activeCai.expirationDate,
          isActive: activeCai.isActive,
        },
        now,
        {
          warningRemainingPercent: company?.caiWarnPercent ?? 20,
          criticalRemainingPercent: company?.caiCritPercent ?? 5,
          warningDaysRemaining: company?.caiWarnDays ?? 30,
          criticalDaysRemaining: company?.caiCritDays ?? 7,
        },
      )
    : null;

  return (
    <PosWorkspace
      emissionPointId={emissionPoint?.id ?? ""}
      fiscalMode={company?.fiscalMode ?? "CAI_LOCAL"}
      consumerFinalThresholdCents={company?.consumerFinalThresholdCents ?? 1_000_000}
      openCashSession={
        openCashSession
          ? { id: openCashSession.id, cashierName: openCashSession.user.name }
          : null
      }
      caiEvaluation={caiEvaluation}
      activeCaiString={activeCai?.cai ?? null}
      products={products.map((p) => ({
        id: p.id,
        sku: p.sku,
        barcode: p.barcode,
        name: p.name,
        category: p.category,
        unit: p.unit,
        unitPriceCents: p.unitPriceCents,
        taxTreatment: p.taxTreatment as
          | "GRAVADO_15"
          | "GRAVADO_18"
          | "EXENTO"
          | "EXONERADO"
          | "TASA_CERO",
        priceIncludesIsv: p.priceIncludesIsv,
        stockMilliUnits: p.stockMilliUnits,
      }))}
      initialCustomers={customers.map((c) => ({
        id: c.id,
        customerType: c.customerType as "CONSUMIDOR_FINAL" | "OBLIGADO_TRIBUTARIO" | "EXONERADO",
        name: c.name,
        rtn: c.rtn,
        idType: c.idType,
        idNumber: c.idNumber,
        address: c.address,
        exemptPurchaseOrderNumber: c.exemptPurchaseOrderNumber,
        exoneratedRegistryCertificate: c.exoneratedRegistryCertificate,
        sagRegistryNumber: c.sagRegistryNumber,
        creditDays: c.creditDays,
      }))}
    />
  );
}
