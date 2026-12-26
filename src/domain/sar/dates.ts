import { DomainError } from "./errors";

export const HONDURAS_TIMEZONE = "America/Tegucigalpa";

export interface CalendarDate {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Extrae año, mes y día en la zona horaria oficial de Honduras (America/Tegucigalpa, UTC-6).
 */
export function toHondurasCalendarDate(input: Date | string): CalendarDate {
  if (typeof input === "string") {
    const isoMatch = ISO_DATE_REGEX.exec(input.trim());
    if (isoMatch) {
      const year = Number.parseInt(isoMatch[1]!, 10);
      const month = Number.parseInt(isoMatch[2]!, 10);
      const day = Number.parseInt(isoMatch[3]!, 10);
      validateCalendarDate(year, month, day);
      return { year, month, day };
    }
    const parsed = new Date(input);
    if (Number.isNaN(parsed.getTime())) {
      throw new DomainError("VALIDATION_ERROR", `Fecha inválida: "${input}".`, { field: "date" });
    }
    return toHondurasCalendarDate(parsed);
  }

  if (Number.isNaN(input.getTime())) {
    throw new DomainError("VALIDATION_ERROR", "Fecha inválida.", { field: "date" });
  }

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: HONDURAS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(input);
  const year = Number.parseInt(parts.find((p) => p.type === "year")?.value ?? "", 10);
  const month = Number.parseInt(parts.find((p) => p.type === "month")?.value ?? "", 10);
  const day = Number.parseInt(parts.find((p) => p.type === "day")?.value ?? "", 10);
  return { year, month, day };
}

function validateCalendarDate(year: number, month: number, day: number): void {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new DomainError("VALIDATION_ERROR", `Fecha fuera de rango: ${year}-${month}-${day}.`);
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new DomainError("VALIDATION_ERROR", `Fecha calendario inexistente: ${year}-${month}-${day}.`);
  }
}

export function formatIsoCalendarDate(date: CalendarDate | Date | string): string {
  const cal = isCalendarDate(date) ? date : toHondurasCalendarDate(date);
  return `${String(cal.year).padStart(4, "0")}-${String(cal.month).padStart(2, "0")}-${String(cal.day).padStart(2, "0")}`;
}

/**
 * Formatea fecha al formato hondureño DD/MM/AAAA (requerido en facturas y DMC).
 */
export function formatHondurasDate(date: CalendarDate | Date | string): string {
  const cal = isCalendarDate(date) ? date : toHondurasCalendarDate(date);
  return `${String(cal.day).padStart(2, "0")}/${String(cal.month).padStart(2, "0")}/${String(cal.year).padStart(4, "0")}`;
}

/**
 * Formatea fecha y hora en zona horaria America/Tegucigalpa: DD/MM/AAAA HH:mm.
 */
export function formatHondurasDateTime(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    throw new DomainError("VALIDATION_ERROR", "Fecha y hora inválida.");
  }
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: HONDURAS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const h = parts.find((p) => p.type === "hour")?.value ?? "00";
  const min = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${d}/${m}/${y} ${h}:${min}`;
}

function isCalendarDate(value: CalendarDate | Date | string): value is CalendarDate {
  return (
    typeof value === "object" &&
    !(value instanceof Date) &&
    "year" in value &&
    "month" in value &&
    "day" in value
  );
}

/**
 * Diferencia entera en días calendario (to - from) en America/Tegucigalpa.
 * Positivo si `to` es posterior a `from`; 0 si son el mismo día; negativo si `to` ya pasó.
 */
export function diffCalendarDays(
  from: CalendarDate | Date | string,
  to: CalendarDate | Date | string,
): number {
  const a = isCalendarDate(from) ? from : toHondurasCalendarDate(from);
  const b = isCalendarDate(to) ? to : toHondurasCalendarDate(to);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}

function getNextMonth(periodYear: number, periodMonth: number): { year: number; month: number } {
  if (!Number.isSafeInteger(periodYear) || !Number.isSafeInteger(periodMonth) || periodMonth < 1 || periodMonth > 12) {
    throw new DomainError("VALIDATION_ERROR", `Período fiscal inválido: ${periodYear}-${periodMonth}.`);
  }
  if (periodMonth === 12) {
    return { year: periodYear + 1, month: 1 };
  }
  return { year: periodYear, month: periodMonth + 1 };
}

/**
 * Fecha límite de declaración y pago del ISV: primeros diez (10) días calendario del mes siguiente.
 */
export function getIsvDueDate(periodYear: number, periodMonth: number): CalendarDate {
  const next = getNextMonth(periodYear, periodMonth);
  return { year: next.year, month: next.month, day: 10 };
}

/**
 * Fecha límite de presentación de la DMC (formulario 527): primeros ocho (8) días calendario del mes siguiente.
 */
export function getDmcDueDate(periodYear: number, periodMonth: number): CalendarDate {
  const next = getNextMonth(periodYear, periodMonth);
  return { year: next.year, month: next.month, day: 8 };
}

/**
 * Fecha límite aproximada de comunicación de documentos no utilizados (art. 42):
 * primeros diez (10) días hábiles (lunes a viernes) del mes siguiente.
 */
export function getUnusedDocumentsNoticeDueDate(
  periodYear: number,
  periodMonth: number,
): CalendarDate {
  const next = getNextMonth(periodYear, periodMonth);
  let businessDays = 0;
  let day = 0;
  while (businessDays < 10) {
    day += 1;
    const dow = new Date(Date.UTC(next.year, next.month - 1, day)).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      businessDays += 1;
    }
  }
  return { year: next.year, month: next.month, day };
}
