import { CaiManagement } from "@/components/cai/cai-management";
import {
  evaluateCaiAuthorization,
  getUnusedRangeNotice,
} from "@/domain/sar/cai-authorization";
import { getDocumentTypeDefinition } from "@/domain/sar/document-types";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function CaiPage() {
  const now = new Date();
  const [company, emissionPoint, authorizations] = await Promise.all([
    prisma.company.findFirstOrThrow(),
    prisma.emissionPoint.findFirstOrThrow({
      include: { establishment: true },
    }),
    prisma.caiAuthorization.findMany({
      include: { emissionPoint: { include: { establishment: true } } },
      orderBy: [{ documentTypeCode: "asc" }, { isActive: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  const thresholds = {
    warningRemainingPercent: company.caiWarnPercent,
    criticalRemainingPercent: company.caiCritPercent,
    warningDaysRemaining: company.caiWarnDays,
    criticalDaysRemaining: company.caiCritDays,
  };

  const rows = authorizations.map((a) => {
    const state = {
      id: a.id,
      cai: a.cai,
      establishment: a.emissionPoint.establishment.code,
      emissionPoint: a.emissionPoint.code,
      documentTypeCode: a.documentTypeCode,
      rangeStart: a.rangeStart,
      rangeEnd: a.rangeEnd,
      nextCorrelative: a.nextCorrelative,
      expirationDate: a.expirationDate,
      isActive: a.isActive,
    };
    return {
      id: a.id,
      cai: a.cai,
      documentTypeCode: a.documentTypeCode,
      documentTypeName: getDocumentTypeDefinition(a.documentTypeCode)?.name ?? a.documentTypeCode,
      rangeStart: a.rangeStart,
      rangeEnd: a.rangeEnd,
      nextCorrelative: a.nextCorrelative,
      expirationDate: a.expirationDate,
      isActive: a.isActive,
      evaluation: evaluateCaiAuthorization(state, now, thresholds),
      unusedNotice: getUnusedRangeNotice(state, now),
    };
  });

  return (
    <CaiManagement
      emissionPointId={emissionPoint.id}
      emissionPointLabel={`${emissionPoint.establishment.code}-${emissionPoint.code} (${emissionPoint.name})`}
      authorizations={rows}
      companyConfig={{
        fiscalMode: company.fiscalMode as "CAI_LOCAL" | "SAR_ELECTRONIC_739_2026",
        consumerFinalThresholdCents: company.consumerFinalThresholdCents,
        caiWarnPercent: company.caiWarnPercent,
        caiCritPercent: company.caiCritPercent,
        caiWarnDays: company.caiWarnDays,
        caiCritDays: company.caiCritDays,
        emissionModality: company.emissionModality as "AUTOIMPRESOR" | "IMPRENTA",
        printerName: company.printerName ?? "",
        printerRtn: company.printerRtn ?? "",
        printerCertificate: company.printerCertificate ?? "",
      }}
    />
  );
}
