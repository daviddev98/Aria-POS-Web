import { InventoryView } from "@/components/inventory/inventory-view";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const products = await prisma.product.findMany({
    where: { isActive: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  return (
    <InventoryView
      products={products.map((p) => ({
        id: p.id,
        sku: p.sku,
        barcode: p.barcode,
        name: p.name,
        category: p.category,
        unit: p.unit,
        unitPriceCents: p.unitPriceCents,
        taxTreatment: p.taxTreatment,
        priceIncludesIsv: p.priceIncludesIsv,
        stockMilliUnits: p.stockMilliUnits,
        minStockMilliUnits: p.minStockMilliUnits,
      }))}
    />
  );
}
