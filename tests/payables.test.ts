import { describe, expect, it } from "vitest";
import {
  applyPayablePayment,
  evaluatePayable,
  summarizePayables,
} from "@/domain/sales/payables";
import { DomainError } from "@/domain/sar/errors";

describe("payables (cuentas por pagar a proveedores)", () => {
  it("evalúa estados pendiente, parcial, vencida y pagada según fecha inyectada", () => {
    const pending = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 0,
      dueDate: "2026-11-15",
      currentDate: "2026-11-01",
    });
    expect(pending).toEqual({
      balanceCents: 400_000,
      status: "PENDIENTE",
      daysOverdue: 0,
      daysUntilDue: 14,
    });

    const partial = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 150_000,
      dueDate: "2026-11-05",
      currentDate: "2026-11-01",
    });
    expect(partial).toEqual({
      balanceCents: 250_000,
      status: "PARCIAL",
      daysOverdue: 0,
      daysUntilDue: 4,
    });

    const overdue = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 100_000,
      dueDate: "2026-10-26",
      currentDate: "2026-11-01",
    });
    expect(overdue).toEqual({
      balanceCents: 300_000,
      status: "VENCIDA",
      daysOverdue: 6,
      daysUntilDue: -6,
    });

    const paid = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 400_000,
      dueDate: "2026-10-26",
      currentDate: "2026-11-01",
    });
    expect(paid).toEqual({
      balanceCents: 0,
      status: "PAGADA",
      daysOverdue: 0,
      daysUntilDue: 0,
    });
  });

  it("aplica pagos válidos y rechaza pagos mayores al saldo o no positivos", () => {
    expect(applyPayablePayment(250_000, 100_000)).toBe(150_000);
    expect(applyPayablePayment(150_000, 150_000)).toBe(0);

    expect(() => applyPayablePayment(150_000, 150_001)).toThrow(DomainError);
    expect(() => applyPayablePayment(150_000, 0)).toThrow(DomainError);
    expect(() => applyPayablePayment(150_000, -100)).toThrow(DomainError);
    expect(() =>
      evaluatePayable({
        originalAmountCents: 100_000,
        paidAmountCents: 120_000,
        dueDate: "2026-11-10",
        currentDate: "2026-11-01",
      }),
    ).toThrow(DomainError);
  });

  it("consolida totales de saldo pendiente, vencido y por vencer en 7 días", () => {
    const summary = summarizePayables([
      evaluatePayable({
        originalAmountCents: 400_000,
        paidAmountCents: 0,
        dueDate: "2026-11-15",
        currentDate: "2026-11-01",
      }),
      evaluatePayable({
        originalAmountCents: 400_000,
        paidAmountCents: 150_000,
        dueDate: "2026-11-05",
        currentDate: "2026-11-01",
      }),
      evaluatePayable({
        originalAmountCents: 400_000,
        paidAmountCents: 100_000,
        dueDate: "2026-10-26",
        currentDate: "2026-11-01",
      }),
      evaluatePayable({
        originalAmountCents: 200_000,
        paidAmountCents: 200_000,
        dueDate: "2026-10-20",
        currentDate: "2026-11-01",
      }),
    ]);

    expect(summary).toEqual({
      totalBalanceCents: 950_000,
      overdueBalanceCents: 300_000,
      dueSoonBalanceCents: 250_000,
      activeCount: 3,
      overdueCount: 1,
      paidCount: 1,
    });
  });
});
