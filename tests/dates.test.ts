import { describe, expect, it } from "vitest";
import {
  diffCalendarDays,
  formatHondurasDate,
  formatHondurasDateTime,
  formatIsoCalendarDate,
  getDmcDueDate,
  getIsvDueDate,
  getUnusedDocumentsNoticeDueDate,
  toHondurasCalendarDate,
} from "@/domain/sar/dates";
import { DomainError } from "@/domain/sar/errors";

describe("dates (America/Tegucigalpa, vencimientos ISV y DMC)", () => {
  it("calcula vencimientos del ISV (día 10) y de la DMC (día 8) incluyendo cambio de año", () => {
    expect(formatHondurasDate(getIsvDueDate(2026, 10))).toBe("10/11/2026");
    expect(formatHondurasDate(getDmcDueDate(2026, 10))).toBe("08/11/2026");

    // Cambio de año: diciembre -> enero del año siguiente
    expect(formatHondurasDate(getIsvDueDate(2026, 12))).toBe("10/01/2027");
    expect(formatHondurasDate(getDmcDueDate(2026, 12))).toBe("08/01/2027");

    // Art. 42: primeros 10 días hábiles del mes siguiente
    // Noviembre 2026: 1=dom, 2=lun(1), 3(2), 4(3), 5(4), 6(5), 9(6), 10(7), 11(8), 12(9), 13(10)
    expect(formatHondurasDate(getUnusedDocumentsNoticeDueDate(2026, 10))).toBe("13/11/2026");
  });

  it("interpreta fechas UTC correctamente en zona horaria America/Tegucigalpa (UTC-6)", () => {
    // 2026-11-01T03:00:00Z en UTC es todavía 2026-10-31 21:00 en Tegucigalpa
    const utcMidnightCross = new Date("2026-11-01T03:00:00.000Z");
    const cal = toHondurasCalendarDate(utcMidnightCross);
    expect(cal).toEqual({ year: 2026, month: 10, day: 31 });
    expect(formatIsoCalendarDate(utcMidnightCross)).toBe("2026-10-31");
    expect(formatHondurasDate(utcMidnightCross)).toBe("31/10/2026");
    expect(formatHondurasDateTime(utcMidnightCross)).toBe("31/10/2026 21:00");

    expect(diffCalendarDays(utcMidnightCross, "2026-10-31")).toBe(0);
    expect(diffCalendarDays(utcMidnightCross, "2026-11-01")).toBe(1);
    expect(diffCalendarDays("2026-11-01", utcMidnightCross)).toBe(-1);
  });

  it("rechaza fechas inexistentes o períodos inválidos", () => {
    expect(() => toHondurasCalendarDate("2026-02-30")).toThrow(DomainError);
    expect(() => toHondurasCalendarDate("fecha-invalida")).toThrow(DomainError);
    expect(() => getIsvDueDate(2026, 13)).toThrow(DomainError);
  });
});
