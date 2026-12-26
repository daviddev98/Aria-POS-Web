import { parseCai } from "./cai";
import { diffCalendarDays, formatHondurasDate, formatIsoCalendarDate } from "./dates";
import { formatDocumentNumber } from "./document-number";
import { DomainError } from "./errors";

export type CaiTrafficLight = "VERDE" | "AMARILLO" | "ROJO" | "BLOQUEADO";

export interface CaiThresholds {
  /** Porcentaje restante <= umbral amarillo (por defecto 20%). */
  warningRemainingPercent: number;
  /** Porcentaje restante <= umbral rojo (por defecto 5%). */
  criticalRemainingPercent: number;
  /** Días para vencer <= umbral amarillo (por defecto 30). */
  warningDaysRemaining: number;
  /** Días para vencer <= umbral rojo (por defecto 7). */
  criticalDaysRemaining: number;
}

export const DEFAULT_CAI_THRESHOLDS: Readonly<CaiThresholds> = {
  warningRemainingPercent: 20,
  criticalRemainingPercent: 5,
  warningDaysRemaining: 30,
  criticalDaysRemaining: 7,
};

export interface CaiAuthorizationState {
  id: string;
  cai: string;
  establishment: string;
  emissionPoint: string;
  documentTypeCode: string;
  rangeStart: number;
  rangeEnd: number;
  nextCorrelative: number;
  expirationDate: Date | string;
  isActive: boolean;
}

export interface CaiEvaluation {
  canEmit: boolean;
  trafficLight: CaiTrafficLight;
  blockReason?: "INACTIVE" | "EXPIRED" | "RANGE_EXHAUSTED" | "CORRELATIVE_OUT_OF_RANGE";
  blockMessage?: string;
  daysRemaining: number;
  totalRange: number;
  usedCount: number;
  remainingCount: number;
  remainingPercentInteger: number;
  rangeStartFormatted: string;
  rangeEndFormatted: string;
  nextCorrelativeFormatted?: string;
  expirationDateIso: string;
  expirationDateFormatted: string;
}

export interface UnusedRangeNotice {
  hasUnusedDocuments: boolean;
  unusedCount: number;
  fromFormatted?: string;
  toFormatted?: string;
  message?: string;
}

export function evaluateCaiAuthorization(
  auth: CaiAuthorizationState,
  currentDate: Date | string,
  thresholds: CaiThresholds = DEFAULT_CAI_THRESHOLDS,
): CaiEvaluation {
  // Validar formato CAI almacenado
  parseCai(auth.cai);

  const totalRange = Math.max(0, auth.rangeEnd - auth.rangeStart + 1);
  const usedCount = Math.max(0, Math.min(totalRange, auth.nextCorrelative - auth.rangeStart));
  const remainingCount =
    auth.nextCorrelative > auth.rangeEnd
      ? 0
      : auth.nextCorrelative < auth.rangeStart
        ? 0
        : auth.rangeEnd - auth.nextCorrelative + 1;

  const remainingPercentInteger =
    totalRange > 0 ? Math.floor((remainingCount * 100) / totalRange) : 0;

  const daysRemaining = diffCalendarDays(currentDate, auth.expirationDate);
  const expirationDateIso = formatIsoCalendarDate(auth.expirationDate);
  const expirationDateFormatted = formatHondurasDate(auth.expirationDate);

  const rangeStartFormatted = formatDocumentNumber(
    auth.establishment,
    auth.emissionPoint,
    auth.documentTypeCode,
    auth.rangeStart,
  );
  const rangeEndFormatted = formatDocumentNumber(
    auth.establishment,
    auth.emissionPoint,
    auth.documentTypeCode,
    auth.rangeEnd,
  );
  const nextCorrelativeFormatted =
    auth.nextCorrelative >= auth.rangeStart && auth.nextCorrelative <= auth.rangeEnd
      ? formatDocumentNumber(
          auth.establishment,
          auth.emissionPoint,
          auth.documentTypeCode,
          auth.nextCorrelative,
        )
      : undefined;

  if (!auth.isActive) {
    return {
      canEmit: false,
      trafficLight: "BLOQUEADO",
      blockReason: "INACTIVE",
      blockMessage: "La autorización CAI se encuentra inactiva.",
      daysRemaining,
      totalRange,
      usedCount,
      remainingCount,
      remainingPercentInteger,
      rangeStartFormatted,
      rangeEndFormatted,
      nextCorrelativeFormatted,
      expirationDateIso,
      expirationDateFormatted,
    };
  }

  // Permitido emitir el mismo día de la fecha límite (daysRemaining === 0).
  // Vencido si la fecha de emisión es posterior (daysRemaining < 0).
  if (daysRemaining < 0) {
    return {
      canEmit: false,
      trafficLight: "BLOQUEADO",
      blockReason: "EXPIRED",
      blockMessage: `El CAI venció el ${expirationDateFormatted}. Según el art. 62 del Acuerdo 481-2017, los documentos pierden validez al vencer el plazo autorizado.`,
      daysRemaining,
      totalRange,
      usedCount,
      remainingCount,
      remainingPercentInteger,
      rangeStartFormatted,
      rangeEndFormatted,
      nextCorrelativeFormatted,
      expirationDateIso,
      expirationDateFormatted,
    };
  }

  if (auth.nextCorrelative > auth.rangeEnd) {
    return {
      canEmit: false,
      trafficLight: "BLOQUEADO",
      blockReason: "RANGE_EXHAUSTED",
      blockMessage: `El rango autorizado (${rangeStartFormatted} a ${rangeEndFormatted}) se encuentra agotado.`,
      daysRemaining,
      totalRange,
      usedCount,
      remainingCount: 0,
      remainingPercentInteger: 0,
      rangeStartFormatted,
      rangeEndFormatted,
      expirationDateIso,
      expirationDateFormatted,
    };
  }

  if (auth.nextCorrelative < auth.rangeStart) {
    return {
      canEmit: false,
      trafficLight: "BLOQUEADO",
      blockReason: "CORRELATIVE_OUT_OF_RANGE",
      blockMessage: `El siguiente correlativo (${auth.nextCorrelative}) está fuera del rango autorizado (${auth.rangeStart} - ${auth.rangeEnd}).`,
      daysRemaining,
      totalRange,
      usedCount,
      remainingCount: 0,
      remainingPercentInteger: 0,
      rangeStartFormatted,
      rangeEndFormatted,
      expirationDateIso,
      expirationDateFormatted,
    };
  }

  // Semáforo con comparación entera exacta: remainingCount / totalRange <= threshold / 100
  const isCriticalRange = remainingCount * 100 <= totalRange * thresholds.criticalRemainingPercent;
  const isCriticalDate = daysRemaining <= thresholds.criticalDaysRemaining;
  const isWarningRange = remainingCount * 100 <= totalRange * thresholds.warningRemainingPercent;
  const isWarningDate = daysRemaining <= thresholds.warningDaysRemaining;

  let trafficLight: CaiTrafficLight = "VERDE";
  if (isCriticalRange || isCriticalDate) {
    trafficLight = "ROJO";
  } else if (isWarningRange || isWarningDate) {
    trafficLight = "AMARILLO";
  }

  return {
    canEmit: true,
    trafficLight,
    daysRemaining,
    totalRange,
    usedCount,
    remainingCount,
    remainingPercentInteger,
    rangeStartFormatted,
    rangeEndFormatted,
    nextCorrelativeFormatted,
    expirationDateIso,
    expirationDateFormatted,
  };
}

export function assertCanEmitWithCai(
  auth: CaiAuthorizationState | null | undefined,
  currentDate: Date | string,
  thresholds?: CaiThresholds,
): CaiEvaluation {
  if (!auth) {
    throw new DomainError(
      "CAI_NOT_FOUND",
      "No existe una autorización CAI activa para este tipo de documento y punto de emisión.",
      { field: "caiAuthorizationId" },
    );
  }

  const evaluation = evaluateCaiAuthorization(auth, currentDate, thresholds);
  if (!evaluation.canEmit) {
    switch (evaluation.blockReason) {
      case "INACTIVE":
        throw new DomainError("CAI_INACTIVE", evaluation.blockMessage ?? "CAI inactivo.", {
          field: "caiAuthorizationId",
        });
      case "EXPIRED":
        throw new DomainError("CAI_EXPIRED", evaluation.blockMessage ?? "CAI vencido.", {
          field: "caiAuthorizationId",
        });
      case "RANGE_EXHAUSTED":
        throw new DomainError(
          "CAI_RANGE_EXHAUSTED",
          evaluation.blockMessage ?? "Rango CAI agotado.",
          { field: "caiAuthorizationId" },
        );
      default:
        throw new DomainError(
          "CAI_CORRELATIVE_OUT_OF_RANGE",
          evaluation.blockMessage ?? "Correlativo fuera de rango autorizado.",
          { field: "caiAuthorizationId" },
        );
    }
  }

  return evaluation;
}

/**
 * Aviso informativo para documentos no utilizados (art. 42 Acuerdo 481-2017):
 * Cuando vence la autorización y quedan correlativos sin utilizar, el contribuyente
 * debe comunicarlos al SAR dentro de los primeros diez (10) días hábiles del mes siguiente.
 */
export function getUnusedRangeNotice(
  auth: CaiAuthorizationState,
  currentDate: Date | string,
): UnusedRangeNotice {
  const daysRemaining = diffCalendarDays(currentDate, auth.expirationDate);
  const remainingCount =
    auth.nextCorrelative >= auth.rangeStart && auth.nextCorrelative <= auth.rangeEnd
      ? auth.rangeEnd - auth.nextCorrelative + 1
      : 0;

  if (daysRemaining >= 0 || remainingCount <= 0) {
    return { hasUnusedDocuments: false, unusedCount: 0 };
  }

  const fromFormatted = formatDocumentNumber(
    auth.establishment,
    auth.emissionPoint,
    auth.documentTypeCode,
    auth.nextCorrelative,
  );
  const toFormatted = formatDocumentNumber(
    auth.establishment,
    auth.emissionPoint,
    auth.documentTypeCode,
    auth.rangeEnd,
  );

  return {
    hasUnusedDocuments: true,
    unusedCount: remainingCount,
    fromFormatted,
    toFormatted,
    message: `Rango no utilizado (${remainingCount} documentos: ${fromFormatted} a ${toFormatted}). Comunicar al SAR dentro de los primeros 10 días hábiles del mes siguiente (art. 42, Acuerdo 481-2017).`,
  };
}
