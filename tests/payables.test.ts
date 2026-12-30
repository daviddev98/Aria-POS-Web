import { describe, expect, it } from "vitest";
import {
  allocatePaymentToInstallments,
  applyPayablePayment,
  evaluatePayable,
  generateInstallmentSchedule,
  summarizePayables,
} from "@/domain/sales/payables";
import { DomainError } from "@/domain/sar/errors";

describe("payables (cuentas por pagar corrientes y al crédito con cuotas)", () => {
  it("evalúa cuentas corrientes: pendiente, parcial, vencida, pagada y porcentaje completado", () => {
    const pending = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 0,
      dueDate: "2026-11-15",
      currentDate: "2026-11-01",
    });
    expect(pending.status).toBe("PENDIENTE");
    expect(pending.balanceCents).toBe(400_000);
    expect(pending.completionPercent).toBe(0);
    expect(pending.daysUntilDue).toBe(14);

    const partial = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 150_000,
      dueDate: "2026-11-05",
      currentDate: "2026-11-01",
    });
    expect(partial.status).toBe("PARCIAL");
    expect(partial.balanceCents).toBe(250_000);
    expect(partial.completionPercent).toBe(37);

    const overdue = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 100_000,
      dueDate: "2026-10-26",
      currentDate: "2026-11-01",
    });
    expect(overdue.status).toBe("VENCIDA");
    expect(overdue.daysOverdue).toBe(6);
    expect(overdue.completionPercent).toBe(25);

    const paid = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 400_000,
      dueDate: "2026-10-26",
      currentDate: "2026-11-01",
    });
    expect(paid.status).toBe("PAGADA");
    expect(paid.balanceCents).toBe(0);
    expect(paid.completionPercent).toBe(100);
  });

  it("genera plan de cuotas exacto en centavos (mensual, quincenal y semanal) sin perder centavos", () => {
    // 10000 centavos (L 100.00) / 3 cuotas = 3334 + 3333 + 3333 = 10000 exactos
    const monthly = generateInstallmentSchedule({
      totalAmountCents: 10_000,
      installmentCount: 3,
      firstDueDate: "2026-01-31",
      frequency: "MENSUAL",
    });
    expect(monthly.map((m) => m.amountCents)).toEqual([3334, 3333, 3333]);
    expect(monthly.map((m) => m.dueDate)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);

    const biweekly = generateInstallmentSchedule({
      totalAmountCents: 20_000,
      installmentCount: 2,
      firstDueDate: "2026-11-01",
      frequency: "QUINCENAL",
    });
    expect(biweekly.map((m) => m.dueDate)).toEqual(["2026-11-01", "2026-11-16"]);

    const weekly = generateInstallmentSchedule({
      totalAmountCents: 14_000,
      installmentCount: 2,
      firstDueDate: "2026-11-01",
      frequency: "SEMANAL",
    });
    expect(weekly.map((m) => m.dueDate)).toEqual(["2026-11-01", "2026-11-08"]);

    expect(() =>
      generateInstallmentSchedule({
        totalAmountCents: 10_000,
        installmentCount: 0,
        firstDueDate: "2026-11-01",
        frequency: "MENSUAL",
      }),
    ).toThrow(DomainError);
  });

  it("asigna pagos FIFO a cuotas y detecta mora en cuentas al crédito aunque la fecha final sea futura", () => {
    const schedule = generateInstallmentSchedule({
      totalAmountCents: 400_000,
      installmentCount: 4,
      firstDueDate: "2026-10-01",
      frequency: "MENSUAL",
    });

    // Pagar cuota 1 completa + mitad de cuota 2 (150,000)
    const allocs = allocatePaymentToInstallments(schedule, 150_000);
    expect(allocs).toEqual([
      { installmentNumber: 1, addedPaidCents: 100_000, newPaidAmountCents: 100_000 },
      { installmentNumber: 2, addedPaidCents: 50_000, newPaidAmountCents: 50_000 },
    ]);

    const updated = schedule.map((inst) => {
      const hit = allocs.find((a) => a.installmentNumber === inst.installmentNumber);
      return hit ? { ...inst, paidAmountCents: hit.newPaidAmountCents } : inst;
    });

    // Al 2026-11-10, la cuota 2 (vencía 2026-11-01) solo tiene 50% -> VENCIDA (+9 días) aunque cuota 4 sea en 2027!
    const evalOverdue = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 150_000,
      dueDate: "2027-01-01",
      currentDate: "2026-11-10",
      payableType: "CREDITO",
      installments: updated,
    });
    expect(evalOverdue.status).toBe("VENCIDA");
    expect(evalOverdue.paidInstallments).toBe(1);
    expect(evalOverdue.overdueInstallments).toBe(1);
    expect(evalOverdue.daysOverdue).toBe(9);
    expect(evalOverdue.completionPercent).toBe(37);
    expect(evalOverdue.nextDueDate).toBe("2026-11-01");

    // Al 2026-10-25 (antes de cuota 2), está PARCIAL y al día
    const evalOnTrack = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 150_000,
      dueDate: "2027-01-01",
      currentDate: "2026-10-25",
      payableType: "CREDITO",
      installments: updated,
    });
    expect(evalOnTrack.status).toBe("PARCIAL");
    expect(evalOnTrack.overdueInstallments).toBe(0);
    expect(evalOnTrack.daysUntilDue).toBe(7);

    // Completamente pagada -> PAGADA 100%
    const paidSchedule = schedule.map((inst) => ({ ...inst, paidAmountCents: inst.amountCents }));
    const evalPaid = evaluatePayable({
      originalAmountCents: 400_000,
      paidAmountCents: 400_000,
      dueDate: "2027-01-01",
      currentDate: "2026-11-10",
      payableType: "CREDITO",
      installments: paidSchedule,
    });
    expect(evalPaid.status).toBe("PAGADA");
    expect(evalPaid.completionPercent).toBe(100);
    expect(evalPaid.paidInstallments).toBe(4);
  });

  it("valida pagos contra saldo y consolida avance global", () => {
    expect(applyPayablePayment(250_000, 100_000)).toBe(150_000);
    expect(() => applyPayablePayment(150_000, 150_001)).toThrow(DomainError);
    expect(() => applyPayablePayment(150_000, 0)).toThrow(DomainError);
    expect(() =>
      evaluatePayable({
        originalAmountCents: 100_000,
        paidAmountCents: 120_000,
        dueDate: "2026-11-10",
        currentDate: "2026-11-01",
      }),
    ).toThrow(DomainError);

    const items = [
      {
        originalAmountCents: 400_000,
        paidAmountCents: 0,
        evaluation: evaluatePayable({
          originalAmountCents: 400_000,
          paidAmountCents: 0,
          dueDate: "2026-11-15",
          currentDate: "2026-11-01",
        }),
      },
      {
        originalAmountCents: 400_000,
        paidAmountCents: 150_000,
        evaluation: evaluatePayable({
          originalAmountCents: 400_000,
          paidAmountCents: 150_000,
          dueDate: "2026-11-05",
          currentDate: "2026-11-01",
        }),
      },
      {
        originalAmountCents: 400_000,
        paidAmountCents: 100_000,
        evaluation: evaluatePayable({
          originalAmountCents: 400_000,
          paidAmountCents: 100_000,
          dueDate: "2026-10-26",
          currentDate: "2026-11-01",
        }),
      },
      {
        originalAmountCents: 200_000,
        paidAmountCents: 200_000,
        evaluation: evaluatePayable({
          originalAmountCents: 200_000,
          paidAmountCents: 200_000,
          dueDate: "2026-10-20",
          currentDate: "2026-11-01",
        }),
      },
    ];

    const summary = summarizePayables(items);
    expect(summary).toEqual({
      totalOriginalCents: 1_400_000,
      totalPaidCents: 450_000,
      totalBalanceCents: 950_000,
      overdueBalanceCents: 300_000,
      dueSoonBalanceCents: 250_000,
      overallCompletionPercent: 32,
      activeCount: 3,
      overdueCount: 1,
      paidCount: 1,
    });
  });
});
