import { formatHondurasDate, toHondurasCalendarDate } from "../sar/dates";
import { DomainError } from "../sar/errors";
import { buildCsvDocument } from "../sar/exports";
import {
  addMoney,
  assertNonNegativeCents,
  assertPositiveCents,
  bigIntToSafeCents,
  Cents,
  formatPlainDecimal,
  roundDivHalfUp,
  subtractMoney,
} from "../sar/money";

export type FixedAssetCategoryCode =
  | "TERRENO"
  | "EDIFICIO"
  | "MAQUINARIA"
  | "MOBILIARIO"
  | "VEHICULO"
  | "COMPUTO"
  | "HERRAMIENTAS";

export type FixedAssetStatus = "ACTIVO" | "DEPRECIADO" | "DADO_DE_BAJA";

export interface FixedAssetCategoryPolicy {
  readonly code: FixedAssetCategoryCode;
  readonly name: string;
  readonly depreciable: boolean;
  /** Vida útil estándar según Reglamento Especial de Depreciación SAR Honduras (en años). */
  readonly defaultUsefulLifeYears: number;
  /** Tasa anual en puntos básicos (ej. 250 = 2.5%, 2500 = 25%). */
  readonly annualRateBps: number;
}

/**
 * Catálogo de vidas útiles y tasas anuales en línea recta conforme a la Ley del ISR
 * y el Reglamento Especial de Depreciación, Amortización y Agotamiento de Activos (SAR Honduras).
 */
export const FIXED_ASSET_CATEGORIES: Readonly<
  Record<FixedAssetCategoryCode, FixedAssetCategoryPolicy>
> = {
  TERRENO: {
    code: "TERRENO",
    name: "Terrenos",
    depreciable: false,
    defaultUsefulLifeYears: 0,
    annualRateBps: 0,
  },
  EDIFICIO: {
    code: "EDIFICIO",
    name: "Edificios y construcciones",
    depreciable: true,
    defaultUsefulLifeYears: 40,
    annualRateBps: 250, // 2.5 %
  },
  MAQUINARIA: {
    code: "MAQUINARIA",
    name: "Maquinaria y equipo",
    depreciable: true,
    defaultUsefulLifeYears: 10,
    annualRateBps: 1000, // 10 %
  },
  MOBILIARIO: {
    code: "MOBILIARIO",
    name: "Mobiliario y equipo de oficina",
    depreciable: true,
    defaultUsefulLifeYears: 10,
    annualRateBps: 1000, // 10 %
  },
  VEHICULO: {
    code: "VEHICULO",
    name: "Vehículos y equipo de transporte",
    depreciable: true,
    defaultUsefulLifeYears: 5,
    annualRateBps: 2000, // 20 %
  },
  COMPUTO: {
    code: "COMPUTO",
    name: "Equipo de computación",
    depreciable: true,
    defaultUsefulLifeYears: 4,
    annualRateBps: 2500, // 25 %
  },
  HERRAMIENTAS: {
    code: "HERRAMIENTAS",
    name: "Herramientas y accesorios",
    depreciable: true,
    defaultUsefulLifeYears: 4,
    annualRateBps: 2500, // 25 %
  },
};

export const FIXED_ASSET_CATEGORY_LIST: readonly FixedAssetCategoryPolicy[] = [
  FIXED_ASSET_CATEGORIES.EDIFICIO,
  FIXED_ASSET_CATEGORIES.MAQUINARIA,
  FIXED_ASSET_CATEGORIES.MOBILIARIO,
  FIXED_ASSET_CATEGORIES.VEHICULO,
  FIXED_ASSET_CATEGORIES.COMPUTO,
  FIXED_ASSET_CATEGORIES.HERRAMIENTAS,
  FIXED_ASSET_CATEGORIES.TERRENO,
];

/**
 * Calcula el valor residual estándar del 1 % usado en la práctica contable y fiscal hondureña.
 * Para terrenos (no depreciables) no aplica depreciación.
 */
export function calculateDefaultResidualCents(
  acquisitionCostCents: Cents,
  category: FixedAssetCategoryCode,
): Cents {
  assertPositiveCents(acquisitionCostCents, "acquisitionCostCents");
  if (!FIXED_ASSET_CATEGORIES[category].depreciable) {
    return acquisitionCostCents;
  }
  return bigIntToSafeCents(roundDivHalfUp(BigInt(acquisitionCostCents), 100n));
}

export interface FixedAssetInput {
  id: string;
  assetCode: string;
  name: string;
  category: FixedAssetCategoryCode;
  acquisitionDate: string; // YYYY-MM-DD
  acquisitionCostCents: Cents;
  residualValueCents: Cents;
  usefulLifeYears: number;
  status: "ACTIVO" | "DADO_DE_BAJA";
  disposalDate?: string | null;
  disposalAmountCents?: Cents | null;
}

export interface FixedAssetEvaluation {
  depreciable: boolean;
  usefulLifeMonths: number;
  depreciableBaseCents: Cents;
  annualDepreciationCents: Cents;
  monthlyDepreciationCents: Cents;
  elapsedMonths: number;
  remainingMonths: number;
  accumulatedDepreciationCents: Cents;
  netBookValueCents: Cents;
  depreciationProgressPercent: number;
  effectiveStatus: FixedAssetStatus;
}

/**
 * Cuenta los meses calendario completos transcurridos entre dos fechas (inclusivo del mes de corte
 * cuando el día de corte es mayor o igual al día de adquisición).
 */
export function countElapsedDepreciationMonths(
  startDateIso: string,
  asOfDateIso: string,
): number {
  const start = toHondurasCalendarDate(startDateIso);
  const end = toHondurasCalendarDate(asOfDateIso);

  const rawMonths = (end.year - start.year) * 12 + (end.month - start.month);
  if (rawMonths < 0) return 0;
  if (rawMonths === 0) {
    return end.day >= start.day ? 1 : 0;
  }
  return end.day >= start.day ? rawMonths + 1 : rawMonths;
}

/**
 * Evalúa la depreciación en línea recta (SAR Honduras / NIIF PYMES Sección 17) a una fecha de corte.
 * Garantiza que la depreciación acumulada nunca supere la base depreciable (costo - valor residual).
 */
export function evaluateFixedAsset(
  asset: FixedAssetInput,
  asOfDate: Date | string,
): FixedAssetEvaluation {
  assertPositiveCents(asset.acquisitionCostCents, "acquisitionCostCents");
  assertNonNegativeCents(asset.residualValueCents, "residualValueCents");

  if (asset.residualValueCents > asset.acquisitionCostCents) {
    throw new DomainError(
      "INVALID_ASSET_PARAMETERS",
      "El valor residual no puede superar el costo de adquisición.",
      { field: "residualValueCents" },
    );
  }

  const policy = FIXED_ASSET_CATEGORIES[asset.category];
  const isDepreciable = policy.depreciable && asset.usefulLifeYears > 0;

  if (!isDepreciable) {
    return {
      depreciable: false,
      usefulLifeMonths: 0,
      depreciableBaseCents: 0,
      annualDepreciationCents: 0,
      monthlyDepreciationCents: 0,
      elapsedMonths: 0,
      remainingMonths: 0,
      accumulatedDepreciationCents: 0,
      netBookValueCents: asset.status === "DADO_DE_BAJA" ? 0 : asset.acquisitionCostCents,
      depreciationProgressPercent: 0,
      effectiveStatus: asset.status === "DADO_DE_BAJA" ? "DADO_DE_BAJA" : "ACTIVO",
    };
  }

  const usefulLifeMonths = asset.usefulLifeYears * 12;
  const depreciableBaseCents = subtractMoney(asset.acquisitionCostCents, asset.residualValueCents);
  const annualDepreciationCents = bigIntToSafeCents(
    roundDivHalfUp(BigInt(depreciableBaseCents), BigInt(asset.usefulLifeYears)),
  );
  const monthlyDepreciationCents = bigIntToSafeCents(
    roundDivHalfUp(BigInt(depreciableBaseCents), BigInt(usefulLifeMonths)),
  );

  const asOfIso =
    typeof asOfDate === "string"
      ? asOfDate
      : `${toHondurasCalendarDate(asOfDate).year}-${String(toHondurasCalendarDate(asOfDate).month).padStart(2, "0")}-${String(toHondurasCalendarDate(asOfDate).day).padStart(2, "0")}`;

  const cutoffIso =
    asset.status === "DADO_DE_BAJA" && asset.disposalDate && asset.disposalDate < asOfIso
      ? asset.disposalDate
      : asOfIso;

  const rawElapsed = countElapsedDepreciationMonths(asset.acquisitionDate, cutoffIso);
  const cappedElapsed = Math.min(rawElapsed, usefulLifeMonths);
  const remainingMonths = Math.max(0, usefulLifeMonths - cappedElapsed);

  // Al completar la vida útil exacta, la depreciación acumulada es exactamente la base depreciable
  const accumulatedDepreciationCents =
    cappedElapsed >= usefulLifeMonths
      ? depreciableBaseCents
      : Math.min(
          depreciableBaseCents,
          bigIntToSafeCents(
            roundDivHalfUp(
              BigInt(depreciableBaseCents) * BigInt(cappedElapsed),
              BigInt(usefulLifeMonths),
            ),
          ),
        );

  const netBookValueCents =
    asset.status === "DADO_DE_BAJA" && asset.disposalDate && asset.disposalDate <= asOfIso
      ? 0
      : subtractMoney(asset.acquisitionCostCents, accumulatedDepreciationCents);

  const depreciationProgressPercent =
    depreciableBaseCents === 0
      ? 100
      : accumulatedDepreciationCents >= depreciableBaseCents
        ? 100
        : Math.min(99, Math.floor((accumulatedDepreciationCents * 100) / depreciableBaseCents));

  const effectiveStatus: FixedAssetStatus =
    asset.status === "DADO_DE_BAJA"
      ? "DADO_DE_BAJA"
      : accumulatedDepreciationCents >= depreciableBaseCents
        ? "DEPRECIADO"
        : "ACTIVO";

  return {
    depreciable: true,
    usefulLifeMonths,
    depreciableBaseCents,
    annualDepreciationCents,
    monthlyDepreciationCents,
    elapsedMonths: cappedElapsed,
    remainingMonths,
    accumulatedDepreciationCents,
    netBookValueCents,
    depreciationProgressPercent,
    effectiveStatus,
  };
}

/**
 * Calcula el gasto por depreciación devengado estrictamente dentro de un rango de fechas
 * [periodStartIso, periodEndIso] (diferencia entre depreciación acumulada al cierre y al día previo al inicio).
 */
export function calculatePeriodDepreciationExpenseCents(
  asset: FixedAssetInput,
  periodStartIso: string,
  periodEndIso: string,
): Cents {
  if (asset.acquisitionDate > periodEndIso) {
    return 0;
  }

  const startCal = toHondurasCalendarDate(periodStartIso);
  const dayBeforeStartUtc = new Date(Date.UTC(startCal.year, startCal.month - 1, startCal.day - 1));
  const dayBeforeStartIso = `${dayBeforeStartUtc.getUTCFullYear()}-${String(dayBeforeStartUtc.getUTCMonth() + 1).padStart(2, "0")}-${String(dayBeforeStartUtc.getUTCDate()).padStart(2, "0")}`;

  const accAtEnd = evaluateFixedAsset(asset, periodEndIso).accumulatedDepreciationCents;
  const accBeforeStart =
    asset.acquisitionDate > dayBeforeStartIso
      ? 0
      : evaluateFixedAsset(asset, dayBeforeStartIso).accumulatedDepreciationCents;

  return Math.max(0, subtractMoney(accAtEnd, accBeforeStart));
}

export interface FixedAssetsSummary {
  activeGrossCostCents: Cents;
  activeAccumulatedDepreciationCents: Cents;
  activeNetBookValueCents: Cents;
  currentMonthlyDepreciationCents: Cents;
  activeCount: number;
  fullyDepreciatedCount: number;
  disposedCount: number;
}

export function summarizeFixedAssets(
  items: ReadonlyArray<{ asset: FixedAssetInput; evaluation: FixedAssetEvaluation }>,
): FixedAssetsSummary {
  let activeGrossCostCents = 0;
  let activeAccumulatedDepreciationCents = 0;
  let activeNetBookValueCents = 0;
  let currentMonthlyDepreciationCents = 0;
  let activeCount = 0;
  let fullyDepreciatedCount = 0;
  let disposedCount = 0;

  for (const { asset, evaluation } of items) {
    if (evaluation.effectiveStatus === "DADO_DE_BAJA") {
      disposedCount += 1;
      continue;
    }

    activeGrossCostCents = addMoney(activeGrossCostCents, asset.acquisitionCostCents);
    activeAccumulatedDepreciationCents = addMoney(
      activeAccumulatedDepreciationCents,
      evaluation.accumulatedDepreciationCents,
    );
    activeNetBookValueCents = addMoney(activeNetBookValueCents, evaluation.netBookValueCents);

    if (evaluation.effectiveStatus === "DEPRECIADO") {
      fullyDepreciatedCount += 1;
    } else {
      activeCount += 1;
      if (evaluation.depreciable) {
        currentMonthlyDepreciationCents = addMoney(
          currentMonthlyDepreciationCents,
          evaluation.monthlyDepreciationCents,
        );
      }
    }
  }

  return {
    activeGrossCostCents,
    activeAccumulatedDepreciationCents,
    activeNetBookValueCents,
    currentMonthlyDepreciationCents,
    activeCount,
    fullyDepreciatedCount,
    disposedCount,
  };
}

export const FIXED_ASSETS_CSV_HEADERS = [
  "Código",
  "Descripción",
  "Categoría",
  "Fecha adquisición",
  "Vida útil (años)",
  "Costo histórico",
  "Valor residual",
  "Base depreciable",
  "Depreciación mensual",
  "Depreciación acumulada",
  "Valor neto en libros",
  "Avance (%)",
  "Estado",
] as const;

export function exportFixedAssetsCsv(
  items: ReadonlyArray<{ asset: FixedAssetInput; evaluation: FixedAssetEvaluation }>,
): string {
  const rows = items.map(({ asset, evaluation }) => [
    asset.assetCode,
    asset.name,
    FIXED_ASSET_CATEGORIES[asset.category].name,
    formatHondurasDate(asset.acquisitionDate),
    String(asset.usefulLifeYears),
    formatPlainDecimal(asset.acquisitionCostCents),
    formatPlainDecimal(asset.residualValueCents),
    formatPlainDecimal(evaluation.depreciableBaseCents),
    formatPlainDecimal(evaluation.monthlyDepreciationCents),
    formatPlainDecimal(evaluation.accumulatedDepreciationCents),
    formatPlainDecimal(evaluation.netBookValueCents),
    `${evaluation.depreciationProgressPercent}%`,
    evaluation.effectiveStatus,
  ]);

  return buildCsvDocument(FIXED_ASSETS_CSV_HEADERS, rows);
}
