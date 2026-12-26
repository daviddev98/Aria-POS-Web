import { describe, expect, it } from "vitest";
import {
  calculateCashCloseSummary,
  calculateCashCountCents,
  settlePayments,
} from "@/domain/sales/cash-session";
import { DomainError } from "@/domain/sar/errors";

describe("cash-session (pagos mixtos, cambio solo en efectivo y arqueo)", () => {
  it("acepta pagos mixtos exactos y calcula cambio exclusivamente sobre efectivo", () => {
    const mixed = settlePayments(100_000, [
      { method: "TARJETA", amountCents: 60_000, reference: "AUTH-991" },
      { method: "EFECTIVO", amountCents: 50_000 },
    ]);

    expect(mixed.totalPaidCents).toBe(110_000);
    expect(mixed.cashReceivedCents).toBe(50_000);
    expect(mixed.nonCashReceivedCents).toBe(60_000);
    expect(mixed.changeCents).toBe(10_000);
  });

  it("rechaza pago insuficiente o sobrepago con tarjeta/transferencia", () => {
    expect(() => settlePayments(100_000, [{ method: "EFECTIVO", amountCents: 99_999 }])).toThrow(
      DomainError,
    );
    expect(() => settlePayments(100_000, [])).toThrow(DomainError);
    expect(() => settlePayments(100_000, [{ method: "TARJETA", amountCents: 110_000 }])).toThrow(
      DomainError,
    );
  });

  it("calcula conteo por denominaciones de lempiras y determina cuadrado, sobrante o faltante", () => {
    const counted = calculateCashCountCents([
      { denominationCents: 50_000, quantity: 3 }, // L 1,500
      { denominationCents: 10_000, quantity: 2 }, // L 200
      { denominationCents: 50, quantity: 4 }, // L 2
    ]);
    expect(counted).toBe(170_200);

    const exact = calculateCashCloseSummary({
      openingFundCents: 50_000,
      cashSalesNetCents: 120_200,
      cashRefundsCents: 0,
      cashInCents: 0,
      cashOutCents: 0,
      countedCashCents: 170_200,
    });
    expect(exact.status).toBe("CUADRADO");
    expect(exact.differenceCents).toBe(0);

    const surplus = calculateCashCloseSummary({
      openingFundCents: 50_000,
      cashSalesNetCents: 100_000,
      cashRefundsCents: 0,
      cashInCents: 10_000,
      cashOutCents: 20_000,
      countedCashCents: 145_000,
    });
    expect(surplus.expectedCashCents).toBe(140_000);
    expect(surplus.differenceCents).toBe(5_000);
    expect(surplus.status).toBe("SOBRANTE");

    const shortage = calculateCashCloseSummary({
      openingFundCents: 50_000,
      cashSalesNetCents: 100_000,
      cashRefundsCents: 10_000,
      cashInCents: 0,
      cashOutCents: 0,
      countedCashCents: 135_000,
    });
    expect(shortage.expectedCashCents).toBe(140_000);
    expect(shortage.differenceCents).toBe(-5_000);
    expect(shortage.status).toBe("FALTANTE");
  });
});
