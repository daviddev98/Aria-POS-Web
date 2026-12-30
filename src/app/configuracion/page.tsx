import { SettingsView } from "@/components/settings/settings-view";
import {
  AuthProviderType,
  parseModuleVisibilityConfig,
  UserRole,
} from "@/domain/settings/module-visibility";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  const initialTab =
    params.tab === "modulos" || params.tab === "usuarios" ? params.tab : "general";

  const [company, users] = await Promise.all([
    prisma.company.findFirstOrThrow(),
    prisma.user.findMany({
      orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
    }),
  ]);

  const moduleVisibility = parseModuleVisibilityConfig(company.moduleConfigJson);

  return (
    <SettingsView
      initialTab={initialTab}
      company={{
        id: company.id,
        rtn: company.rtn,
        legalName: company.legalName,
        tradeName: company.tradeName,
        headquartersAddress: company.headquartersAddress,
        phone: company.phone,
        email: company.email,
        fiscalMode:
          company.fiscalMode === "SAR_ELECTRONIC_739_2026"
            ? "SAR_ELECTRONIC_739_2026"
            : "CAI_LOCAL",
        emissionModality: company.emissionModality === "IMPRENTA" ? "IMPRENTA" : "AUTOIMPRESOR",
        printerName: company.printerName ?? "",
        printerRtn: company.printerRtn ?? "",
        printerCertificate: company.printerCertificate ?? "",
        consumerFinalThresholdCents: company.consumerFinalThresholdCents,
        caiWarnPercent: company.caiWarnPercent,
        caiCritPercent: company.caiCritPercent,
        caiWarnDays: company.caiWarnDays,
        caiCritDays: company.caiCritDays,
        socialCapitalCents: company.socialCapitalCents,
        priorLegalReserveCents: company.priorLegalReserveCents,
        openingCashCents: company.openingCashCents,
        applySolidarityContribution: company.applySolidarityContribution,
        defaultCurrency: company.defaultCurrency,
        timezone: company.timezone,
        showQuickPosButton: company.showQuickPosButton,
        enableGuidedTours: company.enableGuidedTours,
        isDemoMode: company.isDemoMode,
      }}
      initialModuleVisibility={moduleVisibility}
      users={users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: (u.role as UserRole) || "CAJERO",
        phone: u.phone,
        jobTitle: u.jobTitle,
        department: u.department,
        authProvider: (u.authProvider as AuthProviderType) || "LOCAL",
        externalAuthId: u.externalAuthId,
        notes: u.notes,
        isActive: u.isActive,
        createdAtIso: u.createdAt.toISOString(),
      }))}
    />
  );
}
