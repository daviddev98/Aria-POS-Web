import { FixedAssetsView } from "@/components/accounting/fixed-assets-view";
import {
  evaluateFixedAsset,
  FixedAssetCategoryCode,
  FixedAssetInput,
  summarizeFixedAssets,
} from "@/domain/accounting/fixed-assets";
import { formatIsoCalendarDate } from "@/domain/sar/dates";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function FixedAssetsPage() {
  const todayIso = formatIsoCalendarDate(new Date());
  const assets = await prisma.fixedAsset.findMany({
    orderBy: [{ status: "asc" }, { assetCode: "asc" }],
  });

  const evaluatedItems = assets.map((fa) => {
    const input: FixedAssetInput = {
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
    const evaluation = evaluateFixedAsset(input, todayIso);
    return {
      asset: input,
      evaluation,
      location: fa.location,
      serialNumber: fa.serialNumber,
      supplierName: fa.supplierName,
      invoiceReference: fa.invoiceReference,
      disposalReason: fa.disposalReason,
    };
  });

  const summary = summarizeFixedAssets(
    evaluatedItems.map((i) => ({ asset: i.asset, evaluation: i.evaluation })),
  );

  return (
    <FixedAssetsView
      defaultDateIso={todayIso}
      summary={summary}
      items={evaluatedItems}
    />
  );
}
