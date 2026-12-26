import { describe, expect, it } from "vitest";
import {
  assertCanEmitWithCai,
  CaiAuthorizationState,
  evaluateCaiAuthorization,
  getUnusedRangeNotice,
} from "@/domain/sar/cai-authorization";
import { DomainError } from "@/domain/sar/errors";

const BASE_AUTH: CaiAuthorizationState = {
  id: "cai-1",
  cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
  establishment: "000",
  emissionPoint: "001",
  documentTypeCode: "01",
  rangeStart: 1,
  rangeEnd: 1000,
  nextCorrelative: 101,
  expirationDate: "2026-12-31",
  isActive: true,
};

describe("cai-authorization (vigencia, rangos y semáforo)", () => {
  it("evalua autorización vigente en VERDE cuando supera 20% de rango y 30 días", () => {
    const res = evaluateCaiAuthorization(BASE_AUTH, "2026-10-01");
    expect(res.canEmit).toBe(true);
    expect(res.trafficLight).toBe("VERDE");
    expect(res.remainingCount).toBe(900);
    expect(res.daysRemaining).toBe(91);
    expect(res.nextCorrelativeFormatted).toBe("000-001-01-00000101");
  });

  it("permite emitir el mismo día de la fecha límite (vence hoy) en estado ROJO", () => {
    const res = evaluateCaiAuthorization(BASE_AUTH, "2026-12-31");
    expect(res.canEmit).toBe(true);
    expect(res.daysRemaining).toBe(0);
    expect(res.trafficLight).toBe("ROJO");
    expect(() => assertCanEmitWithCai(BASE_AUTH, "2026-12-31")).not.toThrow();
  });

  it("bloquea cuando venció ayer (fecha posterior a la fecha límite)", () => {
    const res = evaluateCaiAuthorization(BASE_AUTH, "2027-01-01");
    expect(res.canEmit).toBe(false);
    expect(res.trafficLight).toBe("BLOQUEADO");
    expect(res.blockReason).toBe("EXPIRED");
    expect(() => assertCanEmitWithCai(BASE_AUTH, "2027-01-01")).toThrowError(DomainError);

    // Aviso de documentos no utilizados (art. 42)
    const notice = getUnusedRangeNotice(BASE_AUTH, "2027-01-01");
    expect(notice.hasUnusedDocuments).toBe(true);
    expect(notice.unusedCount).toBe(900);
    expect(notice.fromFormatted).toBe("000-001-01-00000101");
    expect(notice.toFormatted).toBe("000-001-01-00001000");
  });

  it("permite emitir el último correlativo del rango y bloquea el siguiente (rango agotado)", () => {
    const lastDoc: CaiAuthorizationState = { ...BASE_AUTH, nextCorrelative: 1000 };
    const evalLast = evaluateCaiAuthorization(lastDoc, "2026-10-01");
    expect(evalLast.canEmit).toBe(true);
    expect(evalLast.remainingCount).toBe(1);
    expect(evalLast.trafficLight).toBe("ROJO");

    const exhausted: CaiAuthorizationState = { ...BASE_AUTH, nextCorrelative: 1001 };
    const evalExhausted = evaluateCaiAuthorization(exhausted, "2026-10-01");
    expect(evalExhausted.canEmit).toBe(false);
    expect(evalExhausted.trafficLight).toBe("BLOQUEADO");
    expect(evalExhausted.blockReason).toBe("RANGE_EXHAUSTED");

    try {
      assertCanEmitWithCai(exhausted, "2026-10-01");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe("CAI_RANGE_EXHAUSTED");
    }
  });

  it("calcula semáforo AMARILLO y ROJO por días o porcentaje con umbrales por defecto y personalizados", () => {
    // Exactamente 20% restante (200 de 1000) => AMARILLO
    const at20 = evaluateCaiAuthorization({ ...BASE_AUTH, nextCorrelative: 801 }, "2026-06-01");
    expect(at20.trafficLight).toBe("AMARILLO");

    // Exactamente 5% restante (50 de 1000) => ROJO
    const at5 = evaluateCaiAuthorization({ ...BASE_AUTH, nextCorrelative: 951 }, "2026-06-01");
    expect(at5.trafficLight).toBe("ROJO");

    // 30 días restantes => AMARILLO
    const days30 = evaluateCaiAuthorization(BASE_AUTH, "2026-12-01");
    expect(days30.daysRemaining).toBe(30);
    expect(days30.trafficLight).toBe("AMARILLO");

    // 7 días restantes => ROJO
    const days7 = evaluateCaiAuthorization(BASE_AUTH, "2026-12-24");
    expect(days7.daysRemaining).toBe(7);
    expect(days7.trafficLight).toBe("ROJO");

    // Umbrales personalizados: 50% warning, 25% critical
    const custom = evaluateCaiAuthorization({ ...BASE_AUTH, nextCorrelative: 601 }, "2026-06-01", {
      warningRemainingPercent: 50,
      criticalRemainingPercent: 25,
      warningDaysRemaining: 45,
      criticalDaysRemaining: 15,
    });
    expect(custom.trafficLight).toBe("AMARILLO");
  });

  it("bloquea cuando no existe CAI, está inactivo o correlativo está por debajo del rango", () => {
    expect(() => assertCanEmitWithCai(null, "2026-10-01")).toThrow(DomainError);

    const inactive = evaluateCaiAuthorization({ ...BASE_AUTH, isActive: false }, "2026-10-01");
    expect(inactive.trafficLight).toBe("BLOQUEADO");
    expect(inactive.blockReason).toBe("INACTIVE");
    expect(() => assertCanEmitWithCai({ ...BASE_AUTH, isActive: false }, "2026-10-01")).toThrow(
      DomainError,
    );

    const outOfRange = evaluateCaiAuthorization(
      { ...BASE_AUTH, rangeStart: 50, nextCorrelative: 10 },
      "2026-10-01",
    );
    expect(outOfRange.canEmit).toBe(false);
    expect(outOfRange.blockReason).toBe("CORRELATIVE_OUT_OF_RANGE");
    expect(() =>
      assertCanEmitWithCai({ ...BASE_AUTH, rangeStart: 50, nextCorrelative: 10 }, "2026-10-01"),
    ).toThrow(DomainError);
  });
});
