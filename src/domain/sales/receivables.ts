import { diffCalendarDays, formatHondurasDate } from "../sar/dates";
import { DomainError } from "../sar/errors";
import {
  assertNonNegativeCents,
  assertPositiveCents,
  Cents,
  formatLempiras,
  subtractMoney,
} from "../sar/money";

export type ReceivableStatus = "PENDIENTE" | "PARCIAL" | "VENCIDA" | "PAGADA";

export interface ReceivableEvaluation {
  balanceCents: Cents;
  status: ReceivableStatus;
  daysOverdue: number;
}

export function evaluateReceivable(input: {
  originalAmountCents: Cents;
  paidAmountCents: Cents;
  dueDate: Date | string;
  currentDate: Date | string;
}): ReceivableEvaluation {
  assertPositiveCents(input.originalAmountCents, "originalAmountCents");
  assertNonNegativeCents(input.paidAmountCents, "paidAmountCents");

  if (input.paidAmountCents > input.originalAmountCents) {
    throw new DomainError(
      "RECEIVABLE_PAYMENT_EXCEEDS_BALANCE",
      "El total abonado no puede exceder el monto original de la cuenta por cobrar.",
    );
  }

  const balanceCents = subtractMoney(input.originalAmountCents, input.paidAmountCents);
  if (balanceCents === 0) {
    return { balanceCents: 0, status: "PAGADA", daysOverdue: 0 };
  }

  const daysUntilDue = diffCalendarDays(input.currentDate, input.dueDate);
  if (daysUntilDue < 0) {
    return {
      balanceCents,
      status: "VENCIDA",
      daysOverdue: Math.abs(daysUntilDue),
    };
  }

  return {
    balanceCents,
    status: input.paidAmountCents > 0 ? "PARCIAL" : "PENDIENTE",
    daysOverdue: 0,
  };
}

export function applyReceivablePayment(balanceCents: Cents, paymentCents: Cents): Cents {
  assertNonNegativeCents(balanceCents, "balanceCents");
  assertPositiveCents(paymentCents, "amountCents");

  if (paymentCents > balanceCents) {
    throw new DomainError(
      "RECEIVABLE_PAYMENT_EXCEEDS_BALANCE",
      `El abono (${formatLempiras(paymentCents)}) no puede superar el saldo pendiente (${formatLempiras(balanceCents)}).`,
      { field: "amountCents" },
    );
  }

  return subtractMoney(balanceCents, paymentCents);
}

/**
 * Construye el enlace wa.me con mensaje codificado en español.
 * No envía ningún mensaje automáticamente; solo abre WhatsApp con el borrador prellenado.
 */
export function buildWhatsAppReminderUrl(input: {
  phone: string;
  customerName: string;
  companyName: string;
  invoiceNumber: string;
  balanceCents: Cents;
  dueDate: Date | string;
}): string {
  const digits = input.phone.replace(/\D/g, "");
  if (digits.length < 8) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El cliente no tiene un número de teléfono válido para generar el recordatorio por WhatsApp.",
      { field: "phone" },
    );
  }

  // Si es un número local hondureño de 8 dígitos, antepone código de país 504
  const normalizedPhone = digits.length === 8 ? `504${digits}` : digits;
  const dueDateFormatted = formatHondurasDate(input.dueDate);
  const balanceFormatted = formatLempiras(input.balanceCents);

  const message = `Hola ${input.customerName}, le saludamos de ${input.companyName}. Le recordamos amablemente que la factura ${input.invoiceNumber} presenta un saldo pendiente de ${balanceFormatted} con vencimiento el ${dueDateFormatted}. ¡Muchas gracias por su preferencia!`;

  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
