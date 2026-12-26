import { DomainError } from "../sar/errors";
import {
  addMoney,
  assertNonNegativeCents,
  assertPositiveCents,
  Cents,
  formatLempiras,
  subtractMoney,
} from "../sar/money";

export type PaymentMethod = "EFECTIVO" | "TARJETA" | "TRANSFERENCIA" | "CREDITO";

export interface PaymentInput {
  method: PaymentMethod;
  amountCents: Cents;
  reference?: string | null;
}

export interface PaymentSettlementResult {
  totalDueCents: Cents;
  totalPaidCents: Cents;
  cashReceivedCents: Cents;
  nonCashReceivedCents: Cents;
  creditAmountCents: Cents;
  changeCents: Cents;
}

/**
 * Valida pagos simples o mixtos:
 * - Cada monto debe ser positivo.
 * - La suma total debe cubrir el total de la venta.
 * - El cambio (vuelto) solo puede otorgarse sobre pagos en EFECTIVO;
 *   los pagos no en efectivo (tarjeta, transferencia, crédito) no pueden superar el total.
 */
export function settlePayments(
  totalDueCents: Cents,
  payments: readonly PaymentInput[],
): PaymentSettlementResult {
  assertNonNegativeCents(totalDueCents, "totalDueCents");

  if (payments.length === 0) {
    throw new DomainError(
      "INSUFFICIENT_PAYMENT",
      "Debe registrar al menos un método de pago para completar la venta.",
      { field: "payments" },
    );
  }

  let cashReceivedCents = 0;
  let nonCashReceivedCents = 0;
  let creditAmountCents = 0;

  for (let i = 0; i < payments.length; i++) {
    const p = payments[i]!;
    assertPositiveCents(p.amountCents, `payments.${i}.amountCents`);
    if (p.method === "EFECTIVO") {
      cashReceivedCents = addMoney(cashReceivedCents, p.amountCents);
    } else if (p.method === "CREDITO") {
      creditAmountCents = addMoney(creditAmountCents, p.amountCents);
      nonCashReceivedCents = addMoney(nonCashReceivedCents, p.amountCents);
    } else {
      nonCashReceivedCents = addMoney(nonCashReceivedCents, p.amountCents);
    }
  }

  const totalPaidCents = addMoney(cashReceivedCents, nonCashReceivedCents);

  if (totalPaidCents < totalDueCents) {
    throw new DomainError(
      "INSUFFICIENT_PAYMENT",
      `Pago insuficiente: recibido ${formatLempiras(totalPaidCents)}, total a pagar ${formatLempiras(totalDueCents)}.`,
      { field: "payments" },
    );
  }

  if (nonCashReceivedCents > totalDueCents) {
    throw new DomainError(
      "INVALID_PAYMENT_AMOUNT",
      `Los pagos que no son en efectivo (${formatLempiras(nonCashReceivedCents)}) no pueden superar el total (${formatLempiras(totalDueCents)}); el cambio solo se entrega sobre efectivo.`,
      { field: "payments" },
    );
  }

  const changeCents = subtractMoney(totalPaidCents, totalDueCents);
  if (changeCents > cashReceivedCents) {
    throw new DomainError(
      "INVALID_PAYMENT_AMOUNT",
      "El cambio calculado no puede exceder el efectivo recibido.",
      { field: "payments" },
    );
  }

  return {
    totalDueCents,
    totalPaidCents,
    cashReceivedCents,
    nonCashReceivedCents,
    creditAmountCents,
    changeCents,
  };
}

/** Denominaciones oficiales de billetes y monedas de Lempira en centavos. */
export const HONDURAS_DENOMINATIONS_CENTS = [
  50_000, // L 500
  20_000, // L 200
  10_000, // L 100
  5_000, // L 50
  2_000, // L 20
  1_000, // L 10
  500, // L 5
  200, // L 2
  100, // L 1
  50, // 50 centavos
  20, // 20 centavos
  10, // 10 centavos
  5, // 5 centavos
] as const;

export interface DenominationCount {
  denominationCents: Cents;
  quantity: number;
}

export function calculateCashCountCents(counts: readonly DenominationCount[]): Cents {
  let total = 0;
  for (const item of counts) {
    assertPositiveCents(item.denominationCents, "denominationCents");
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 0) {
      throw new DomainError(
        "INVALID_QUANTITY",
        "La cantidad de billetes o monedas debe ser un entero no negativo.",
        { field: "denominations" },
      );
    }
    total = addMoney(total, item.denominationCents * item.quantity);
  }
  return total;
}

export type CashCloseStatus = "CUADRADO" | "SOBRANTE" | "FALTANTE";

export interface CashCloseCalculationInput {
  openingFundCents: Cents;
  cashSalesNetCents: Cents; // efectivo recibido menos cambio entregado
  cashRefundsCents: Cents;
  cashInCents: Cents;
  cashOutCents: Cents;
  countedCashCents: Cents;
}

export interface CashCloseSummary {
  expectedCashCents: Cents;
  countedCashCents: Cents;
  differenceCents: Cents;
  status: CashCloseStatus;
}

export function calculateCashCloseSummary(input: CashCloseCalculationInput): CashCloseSummary {
  assertNonNegativeCents(input.openingFundCents, "openingFundCents");
  assertNonNegativeCents(input.cashSalesNetCents, "cashSalesNetCents");
  assertNonNegativeCents(input.cashRefundsCents, "cashRefundsCents");
  assertNonNegativeCents(input.cashInCents, "cashInCents");
  assertNonNegativeCents(input.cashOutCents, "cashOutCents");
  assertNonNegativeCents(input.countedCashCents, "countedCashCents");

  const inflows = addMoney(addMoney(input.openingFundCents, input.cashSalesNetCents), input.cashInCents);
  const outflows = addMoney(input.cashRefundsCents, input.cashOutCents);
  const expectedCashCents = subtractMoney(inflows, outflows);
  const differenceCents = subtractMoney(input.countedCashCents, expectedCashCents);

  const status: CashCloseStatus =
    differenceCents === 0 ? "CUADRADO" : differenceCents > 0 ? "SOBRANTE" : "FALTANTE";

  return {
    expectedCashCents,
    countedCashCents: input.countedCashCents,
    differenceCents,
    status,
  };
}
