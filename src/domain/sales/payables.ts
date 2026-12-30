import { diffCalendarDays } from "../sar/dates";
import { DomainError } from "../sar/errors";
import {
  addMoney,
  assertNonNegativeCents,
  assertPositiveCents,
  Cents,
  formatLempiras,
  subtractMoney,
} from "../sar/money";

export type PayableStatus = "PENDIENTE" | "PARCIAL" | "VENCIDA" | "PAGADA";

export type PayablePaymentMethod = "EFECTIVO" | "TRANSFERENCIA" | "CHEQUE" | "TARJETA";

export interface PayableEvaluation {
  balanceCents: Cents;
  status: PayableStatus;
  daysOverdue: number;
  daysUntilDue: number;
}

export function evaluatePayable(input: {
  originalAmountCents: Cents;
  paidAmountCents: Cents;
  dueDate: Date | string;
  currentDate: Date | string;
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
  const daysUntilDue = diffCalendarDays(input.currentDate, input.dueDate);

  if (balanceCents === 0) {
    return {
      balanceCents: 0,
      status: "PAGADA",
      daysOverdue: 0,
      daysUntilDue: Math.max(0, daysUntilDue),
    };
  }

  if (daysUntilDue < 0) {
    return {
      balanceCents,
      status: "VENCIDA",
      daysOverdue: Math.abs(daysUntilDue),
      daysUntilDue,
    };
  }

  return {
    balanceCents,
    status: input.paidAmountCents > 0 ? "PARCIAL" : "PENDIENTE",
    daysOverdue: 0,
    daysUntilDue,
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
  totalBalanceCents: Cents;
  overdueBalanceCents: Cents;
  dueSoonBalanceCents: Cents;
  activeCount: number;
  overdueCount: number;
  paidCount: number;
}

/**
 * Consolida totales de cuentas por pagar; "por vencer" contempla los próximos `dueSoonDays` (default 7).
 */
export function summarizePayables(
  evaluations: readonly PayableEvaluation[],
  dueSoonDays = 7,
): PayablesSummary {
  let totalBalanceCents = 0;
  let overdueBalanceCents = 0;
  let dueSoonBalanceCents = 0;
  let activeCount = 0;
  let overdueCount = 0;
  let paidCount = 0;

  for (const item of evaluations) {
    if (item.status === "PAGADA") {
      paidCount += 1;
      continue;
    }
    activeCount += 1;
    totalBalanceCents = addMoney(totalBalanceCents, item.balanceCents);

    if (item.status === "VENCIDA") {
      overdueCount += 1;
      overdueBalanceCents = addMoney(overdueBalanceCents, item.balanceCents);
    } else if (item.daysUntilDue >= 0 && item.daysUntilDue <= dueSoonDays) {
      dueSoonBalanceCents = addMoney(dueSoonBalanceCents, item.balanceCents);
    }
  }

  return {
    totalBalanceCents,
    overdueBalanceCents,
    dueSoonBalanceCents,
    activeCount,
    overdueCount,
    paidCount,
  };
}
