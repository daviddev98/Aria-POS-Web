import { diffCalendarDays, formatIsoCalendarDate, toHondurasCalendarDate } from "../sar/dates";
import { DomainError } from "../sar/errors";
import {
  addMoney,
  assertNonNegativeCents,
  assertPositiveCents,
  Cents,
  formatLempiras,
  subtractMoney,
} from "../sar/money";

export type PayableType = "CORRIENTE" | "CREDITO";

export type PayableStatus = "PENDIENTE" | "PARCIAL" | "VENCIDA" | "PAGADA";

export type PayablePaymentMethod = "EFECTIVO" | "TRANSFERENCIA" | "CHEQUE" | "TARJETA";

export type InstallmentFrequency = "MENSUAL" | "QUINCENAL" | "SEMANAL";

export interface PayableInstallmentSnapshot {
  installmentNumber: number;
  dueDate: string; // YYYY-MM-DD
  amountCents: Cents;
  paidAmountCents: Cents;
}

export interface EvaluatedInstallment extends PayableInstallmentSnapshot {
  balanceCents: Cents;
  status: PayableStatus;
  daysOverdue: number;
  daysUntilDue: number;
}

export interface PayableEvaluation {
  balanceCents: Cents;
  status: PayableStatus;
  daysOverdue: number;
  daysUntilDue: number;
  completionPercent: number;
  totalInstallments: number;
  paidInstallments: number;
  overdueInstallments: number;
  nextDueDate: string | null;
  evaluatedInstallments: EvaluatedInstallment[];
}

function addDaysIso(isoDate: string, days: number): string {
  const cal = toHondurasCalendarDate(isoDate);
  const dt = new Date(Date.UTC(cal.year, cal.month - 1, cal.day + days));
  return formatIsoCalendarDate({
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  });
}

function addMonthsClampedIso(isoDate: string, monthsToAdd: number): string {
  const cal = toHondurasCalendarDate(isoDate);
  const totalMonths = cal.year * 12 + (cal.month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(cal.day, lastDayOfTargetMonth);
  return formatIsoCalendarDate({
    year: targetYear,
    month: targetMonth,
    day: targetDay,
  });
}

/**
 * Genera el plan exacto de cuotas en centavos enteros garantizando que la suma de
 * todas las cuotas sea exactamente igual a `totalAmountCents`.
 */
export function generateInstallmentSchedule(input: {
  totalAmountCents: Cents;
  installmentCount: number;
  firstDueDate: string;
  frequency: InstallmentFrequency;
}): PayableInstallmentSnapshot[] {
  assertPositiveCents(input.totalAmountCents, "originalAmountCents");
  if (!Number.isSafeInteger(input.installmentCount) || input.installmentCount < 1 || input.installmentCount > 120) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El número de cuotas debe ser un entero entre 1 y 120.",
      { field: "installmentCount" },
    );
  }

  // Validar fecha de primera cuota
  const normalizedFirstDue = formatIsoCalendarDate(input.firstDueDate);
  const baseCents = Math.floor(input.totalAmountCents / input.installmentCount);
  const remainderCents = input.totalAmountCents - baseCents * input.installmentCount;

  const schedule: PayableInstallmentSnapshot[] = [];
  for (let i = 0; i < input.installmentCount; i++) {
    const dueDate =
      i === 0
        ? normalizedFirstDue
        : input.frequency === "MENSUAL"
          ? addMonthsClampedIso(normalizedFirstDue, i)
          : input.frequency === "QUINCENAL"
            ? addDaysIso(normalizedFirstDue, i * 15)
            : addDaysIso(normalizedFirstDue, i * 7);

    // Distribuir centavos sobrantes en las primeras cuotas para evitar pérdida por redondeo
    const amountCents = baseCents + (i < remainderCents ? 1 : 0);

    schedule.push({
      installmentNumber: i + 1,
      dueDate,
      amountCents,
      paidAmountCents: 0,
    });
  }

  return schedule;
}

/**
 * Aplica un pago en orden cronológico (FIFO) sobre las cuotas pendientes de una cuenta al crédito.
 */
export function allocatePaymentToInstallments(
  installments: readonly PayableInstallmentSnapshot[],
  paymentCents: Cents,
): Array<{ installmentNumber: number; addedPaidCents: Cents; newPaidAmountCents: Cents }> {
  assertPositiveCents(paymentCents, "amountCents");

  const sorted = [...installments].sort((a, b) => a.installmentNumber - b.installmentNumber);
  let remaining = paymentCents;
  const allocations: Array<{
    installmentNumber: number;
    addedPaidCents: Cents;
    newPaidAmountCents: Cents;
  }> = [];

  for (const inst of sorted) {
    if (remaining <= 0) break;
    const unpaid = Math.max(0, subtractMoney(inst.amountCents, inst.paidAmountCents));
    if (unpaid === 0) continue;

    const applied = Math.min(remaining, unpaid);
    remaining = subtractMoney(remaining, applied);
    allocations.push({
      installmentNumber: inst.installmentNumber,
      addedPaidCents: applied,
      newPaidAmountCents: addMoney(inst.paidAmountCents, applied),
    });
  }

  return allocations;
}

export function evaluatePayable(input: {
  originalAmountCents: Cents;
  paidAmountCents: Cents;
  dueDate: Date | string;
  currentDate: Date | string;
  payableType?: PayableType;
  installments?: readonly PayableInstallmentSnapshot[];
}): PayableEvaluation {
  assertPositiveCents(input.originalAmountCents, "originalAmountCents");
  assertNonNegativeCents(input.paidAmountCents, "paidAmountCents");

  if (input.paidAmountCents > input.originalAmountCents) {
    throw new DomainError(
      "PAYABLE_PAYMENT_EXCEEDS_BALANCE",
      "El total pagado no puede exceder el monto original de la cuenta por pagar.",
    );
  }

  const balanceCents = subtractMoney(input.originalAmountCents, input.paidAmountCents);
  const completionPercent =
    balanceCents === 0
      ? 100
      : Math.min(99, Math.floor((input.paidAmountCents * 100) / input.originalAmountCents));

  const rawInstallments = input.installments ?? [];
  const hasSchedule = input.payableType === "CREDITO" && rawInstallments.length > 0;

  if (hasSchedule) {
    const sorted = [...rawInstallments].sort((a, b) => a.installmentNumber - b.installmentNumber);
    const evaluatedInstallments: EvaluatedInstallment[] = sorted.map((inst) => {
      const instBalance = Math.max(0, subtractMoney(inst.amountCents, inst.paidAmountCents));
      const instDaysUntil = diffCalendarDays(input.currentDate, inst.dueDate);

      let instStatus: PayableStatus;
      let instDaysOverdue = 0;

      if (instBalance === 0) {
        instStatus = "PAGADA";
      } else if (instDaysUntil < 0) {
        instStatus = "VENCIDA";
        instDaysOverdue = Math.abs(instDaysUntil);
      } else if (inst.paidAmountCents > 0) {
        instStatus = "PARCIAL";
      } else {
        instStatus = "PENDIENTE";
      }

      return {
        ...inst,
        balanceCents: instBalance,
        status: instStatus,
        daysOverdue: instDaysOverdue,
        daysUntilDue: instDaysUntil,
      };
    });

    const totalInstallments = evaluatedInstallments.length;
    const paidInstallments = evaluatedInstallments.filter((i) => i.status === "PAGADA").length;
    const overdueList = evaluatedInstallments.filter((i) => i.status === "VENCIDA");
    const nextUnpaid = evaluatedInstallments.find((i) => i.balanceCents > 0) ?? null;

    if (balanceCents === 0) {
      return {
        balanceCents: 0,
        status: "PAGADA",
        daysOverdue: 0,
        daysUntilDue: 0,
        completionPercent: 100,
        totalInstallments,
        paidInstallments: totalInstallments,
        overdueInstallments: 0,
        nextDueDate: null,
        evaluatedInstallments,
      };
    }

    if (overdueList.length > 0) {
      const earliestOverdue = overdueList[0]!;
      return {
        balanceCents,
        status: "VENCIDA",
        daysOverdue: earliestOverdue.daysOverdue,
        daysUntilDue: earliestOverdue.daysUntilDue,
        completionPercent,
        totalInstallments,
        paidInstallments,
        overdueInstallments: overdueList.length,
        nextDueDate: earliestOverdue.dueDate,
        evaluatedInstallments,
      };
    }

    const nextDue = nextUnpaid ?? evaluatedInstallments[evaluatedInstallments.length - 1]!;
    return {
      balanceCents,
      status: input.paidAmountCents > 0 ? "PARCIAL" : "PENDIENTE",
      daysOverdue: 0,
      daysUntilDue: nextDue.daysUntilDue,
      completionPercent,
      totalInstallments,
      paidInstallments,
      overdueInstallments: 0,
      nextDueDate: nextDue.dueDate,
      evaluatedInstallments,
    };
  }

  // Obligación corriente (pago único)
  const daysUntilDue = diffCalendarDays(input.currentDate, input.dueDate);
  const dueIso = formatIsoCalendarDate(input.dueDate);

  if (balanceCents === 0) {
    return {
      balanceCents: 0,
      status: "PAGADA",
      daysOverdue: 0,
      daysUntilDue: Math.max(0, daysUntilDue),
      completionPercent: 100,
      totalInstallments: 1,
      paidInstallments: 1,
      overdueInstallments: 0,
      nextDueDate: null,
      evaluatedInstallments: [],
    };
  }

  if (daysUntilDue < 0) {
    return {
      balanceCents,
      status: "VENCIDA",
      daysOverdue: Math.abs(daysUntilDue),
      daysUntilDue,
      completionPercent,
      totalInstallments: 1,
      paidInstallments: 0,
      overdueInstallments: 1,
      nextDueDate: dueIso,
      evaluatedInstallments: [],
    };
  }

  return {
    balanceCents,
    status: input.paidAmountCents > 0 ? "PARCIAL" : "PENDIENTE",
    daysOverdue: 0,
    daysUntilDue,
    completionPercent,
    totalInstallments: 1,
    paidInstallments: 0,
    overdueInstallments: 0,
    nextDueDate: dueIso,
    evaluatedInstallments: [],
  };
}

export function applyPayablePayment(balanceCents: Cents, paymentCents: Cents): Cents {
  assertNonNegativeCents(balanceCents, "balanceCents");
  assertPositiveCents(paymentCents, "amountCents");

  if (paymentCents > balanceCents) {
    throw new DomainError(
      "PAYABLE_PAYMENT_EXCEEDS_BALANCE",
      `El pago (${formatLempiras(paymentCents)}) no puede superar el saldo pendiente (${formatLempiras(balanceCents)}).`,
      { field: "amountCents" },
    );
  }

  return subtractMoney(balanceCents, paymentCents);
}

export interface PayablesSummary {
  totalOriginalCents: Cents;
  totalPaidCents: Cents;
  totalBalanceCents: Cents;
  overdueBalanceCents: Cents;
  dueSoonBalanceCents: Cents;
  overallCompletionPercent: number;
  activeCount: number;
  overdueCount: number;
  paidCount: number;
}

/**
 * Consolida totales y porcentaje global de avance para cuentas por pagar (corrientes y/o al crédito).
 */
export function summarizePayables(
  items: ReadonlyArray<{
    originalAmountCents: Cents;
    paidAmountCents: Cents;
    evaluation: Pick<PayableEvaluation, "balanceCents" | "status" | "daysUntilDue">;
  }>,
  dueSoonDays = 7,
): PayablesSummary {
  let totalOriginalCents = 0;
  let totalPaidCents = 0;
  let totalBalanceCents = 0;
  let overdueBalanceCents = 0;
  let dueSoonBalanceCents = 0;
  let activeCount = 0;
  let overdueCount = 0;
  let paidCount = 0;

  for (const item of items) {
    totalOriginalCents = addMoney(totalOriginalCents, item.originalAmountCents);
    totalPaidCents = addMoney(totalPaidCents, item.paidAmountCents);

    if (item.evaluation.status === "PAGADA") {
      paidCount += 1;
      continue;
    }

    activeCount += 1;
    totalBalanceCents = addMoney(totalBalanceCents, item.evaluation.balanceCents);

    if (item.evaluation.status === "VENCIDA") {
      overdueCount += 1;
      overdueBalanceCents = addMoney(overdueBalanceCents, item.evaluation.balanceCents);
    } else if (item.evaluation.daysUntilDue >= 0 && item.evaluation.daysUntilDue <= dueSoonDays) {
      dueSoonBalanceCents = addMoney(dueSoonBalanceCents, item.evaluation.balanceCents);
    }
  }

  const overallCompletionPercent =
    totalOriginalCents === 0
      ? 0
      : totalBalanceCents === 0
        ? 100
        : Math.min(99, Math.floor((totalPaidCents * 100) / totalOriginalCents));

  return {
    totalOriginalCents,
    totalPaidCents,
    totalBalanceCents,
    overdueBalanceCents,
    dueSoonBalanceCents,
    overallCompletionPercent,
    activeCount,
    overdueCount,
    paidCount,
  };
}
