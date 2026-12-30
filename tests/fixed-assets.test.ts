import { describe, expect, it } from "vitest";
import {
  calculateDefaultResidualCents,
  calculatePeriodDepreciationExpenseCents,
  evaluateFixedAsset,
  exportFixedAssetsCsv,
  FIXED_ASSET_CATEGORIES,
  FixedAssetInput,
  summarizeFixedAssets,
} from "@/domain/accounting/fixed-assets";
import { DomainError } from "@/domain/sar/errors";
import { UTF8_BOM } from "@/domain/sar/exports";

describe("fixed-assets (Activo Fijo y Depreciación Línea Recta SAR Honduras)", () => {
  it("calcula el valor residual del 1% y la depreciación exacta en línea recta para cómputo (4 años / 25%)", () => {
    // Ejemplo oficial HN: Equipo de cómputo L 100,000.00, 4 años, 1% residual = L 1,000.00
    // Base = L 99,000.00, Anual = L 24,750.00, Mensual = L 2,062.50
    const residual = calculateDefaultResidualCents(10_000_000, "COMPUTO");
    expect(residual).toBe(100_000);
    expect(FIXED_ASSET_CATEGORIES.COMPUTO.defaultUsefulLifeYears).toBe(4);
    expect(FIXED_ASSET_CATEGORIES.VEHICULO.defaultUsefulLifeYears).toBe(5);
    expect(FIXED_ASSET_CATEGORIES.EDIFICIO.defaultUsefulLifeYears).toBe(40);

    const asset: FixedAssetInput = {
      id: "fa-1",
      assetCode: "AF-COMP-001",
      name: "Servidor POS Principal",
      category: "COMPUTO",
      acquisitionDate: "2026-01-01",
      acquisitionCostCents: 10_000_000,
      residualValueCents: residual,
      usefulLifeYears: 4,
      status: "ACTIVO",
    };

    const after12Months = evaluateFixedAsset(asset, "2026-12-01");
    expect(after12Months.depreciableBaseCents).toBe(9_900_000);
    expect(after12Months.annualDepreciationCents).toBe(2_475_000);
    expect(after12Months.monthlyDepreciationCents).toBe(206_250);
    expect(after12Months.elapsedMonths).toBe(12);
    expect(after12Months.accumulatedDepreciationCents).toBe(2_475_000);
    expect(after12Months.netBookValueCents).toBe(7_525_000);
    expect(after12Months.effectiveStatus).toBe("ACTIVO");
    expect(after12Months.depreciationProgressPercent).toBe(25);

    // Gasto estrictamente del mes de diciembre 2026: exactamente L 2,062.50
    const decExpense = calculatePeriodDepreciationExpenseCents(asset, "2026-12-01", "2026-12-31");
    expect(decExpense).toBe(206_250);
  });

  it("nunca deprecia por debajo del valor residual al completar vida útil y trata terrenos como no depreciables", () => {
    const oldLaptop: FixedAssetInput = {
      id: "fa-2",
      assetCode: "AF-COMP-002",
      name: "Computadora Caja Antigua",
      category: "COMPUTO",
      acquisitionDate: "2020-01-01",
      acquisitionCostCents: 2_000_000, // L 20,000
      residualValueCents: 20_000, // L 200 (1%)
      usefulLifeYears: 4,
      status: "ACTIVO",
    };

    const fullyDep = evaluateFixedAsset(oldLaptop, "2026-12-30");
    expect(fullyDep.effectiveStatus).toBe("DEPRECIADO");
    expect(fullyDep.accumulatedDepreciationCents).toBe(1_980_000);
    expect(fullyDep.netBookValueCents).toBe(20_000); // Conserva exactamente su valor residual 1%
    expect(fullyDep.depreciationProgressPercent).toBe(100);
    expect(calculatePeriodDepreciationExpenseCents(oldLaptop, "2026-12-01", "2026-12-31")).toBe(0);

    const land: FixedAssetInput = {
      id: "fa-3",
      assetCode: "AF-TER-001",
      name: "Terreno Bodega",
      category: "TERRENO",
      acquisitionDate: "2022-01-01",
      acquisitionCostCents: 50_000_000,
      residualValueCents: calculateDefaultResidualCents(50_000_000, "TERRENO"),
      usefulLifeYears: 0,
      status: "ACTIVO",
    };
    const evalLand = evaluateFixedAsset(land, "2026-12-30");
    expect(evalLand.depreciable).toBe(false);
    expect(evalLand.accumulatedDepreciationCents).toBe(0);
    expect(evalLand.netBookValueCents).toBe(50_000_000);
  });

  it("maneja bajas de activos, resumen consolidado, validación y exportación CSV SAR", () => {
    const disposed: FixedAssetInput = {
      id: "fa-4",
      assetCode: "AF-HER-001",
      name: "Compresor Dado de Baja",
      category: "HERRAMIENTAS",
      acquisitionDate: "2024-01-01",
      acquisitionCostCents: 1_000_000,
      residualValueCents: 10_000,
      usefulLifeYears: 4,
      status: "DADO_DE_BAJA",
      disposalDate: "2025-12-31",
      disposalAmountCents: 300_000,
    };

    const evalDisposed = evaluateFixedAsset(disposed, "2026-12-30");
    expect(evalDisposed.effectiveStatus).toBe("DADO_DE_BAJA");
    expect(evalDisposed.netBookValueCents).toBe(0);

    const activeVehicle: FixedAssetInput = {
      id: "fa-5",
      assetCode: "AF-VEH-001",
      name: "Camión de Reparto",
      category: "VEHICULO",
      acquisitionDate: "2026-01-01",
      acquisitionCostCents: 60_000_000,
      residualValueCents: 600_000,
      usefulLifeYears: 5,
      status: "ACTIVO",
    };
    const evalVehicle = evaluateFixedAsset(activeVehicle, "2026-06-01");

    const summary = summarizeFixedAssets([
      { asset: disposed, evaluation: evalDisposed },
      { asset: activeVehicle, evaluation: evalVehicle },
    ]);
    expect(summary.activeCount).toBe(1);
    expect(summary.disposedCount).toBe(1);
    expect(summary.activeGrossCostCents).toBe(60_000_000);
    expect(summary.activeNetBookValueCents).toBe(evalVehicle.netBookValueCents);

    const csv = exportFixedAssetsCsv([{ asset: activeVehicle, evaluation: evalVehicle }]);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain("AF-VEH-001");
    expect(csv).toContain("Vehículos y equipo de transporte");

    expect(() =>
      evaluateFixedAsset(
        { ...activeVehicle, residualValueCents: 70_000_000 },
        "2026-06-01",
      ),
    ).toThrow(DomainError);
  });
});
