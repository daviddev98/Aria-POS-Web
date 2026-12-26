import { applyPercentageCents, Cents, extractTaxInclusive } from "./money";

export type TaxTreatment =
  | "GRAVADO_15"
  | "GRAVADO_18"
  | "EXENTO"
  | "EXONERADO"
  | "TASA_CERO";

export const TAX_TREATMENT_LABELS: Readonly<Record<TaxTreatment, string>> = {
  GRAVADO_15: "Gravado 15 %",
  GRAVADO_18: "Gravado 18 %",
  EXENTO: "Exento",
  EXONERADO: "Exonerado",
  TASA_CERO: "Tasa Cero (0 %)",
};

export function getTaxRatePercent(treatment: TaxTreatment): 0 | 15 | 18 {
  switch (treatment) {
    case "GRAVADO_15":
      return 15;
    case "GRAVADO_18":
      return 18;
    case "EXENTO":
    case "EXONERADO":
    case "TASA_CERO":
      return 0;
  }
}

/**
 * Calcula el ISV en centavos con redondeo half-up aplicado sobre la base total por tasa.
 */
export function calculateIsvForBase(taxableBaseCents: Cents, ratePercent: 0 | 15 | 18): Cents {
  if (ratePercent === 0 || taxableBaseCents === 0) {
    return 0;
  }
  return applyPercentageCents(taxableBaseCents, ratePercent);
}

export function splitTaxInclusiveByTreatment(
  grossCents: Cents,
  treatment: TaxTreatment,
): { baseCents: Cents; taxCents: Cents } {
  const rate = getTaxRatePercent(treatment);
  if (rate === 0) {
    return { baseCents: grossCents, taxCents: 0 };
  }
  return extractTaxInclusive(grossCents, rate);
}
