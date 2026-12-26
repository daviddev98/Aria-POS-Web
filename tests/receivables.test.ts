import { describe, expect, it } from "vitest";
import {
  applyReceivablePayment,
  buildWhatsAppReminderUrl,
  evaluateReceivable,
} from "@/domain/sales/receivables";
import { DomainError } from "@/domain/sar/errors";

describe("receivables (cuentas por cobrar y recordatorio WhatsApp)", () => {
  it("calcula saldos, estados pendiente/parcial/vencida/pagada y valida abonos", () => {
    const pending = evaluateReceivable({
      originalAmountCents: 250_000,
      paidAmountCents: 0,
      dueDate: "2026-10-30",
      currentDate: "2026-10-15",
    });
    expect(pending).toEqual({ balanceCents: 250_000, status: "PENDIENTE", daysOverdue: 0 });

    const partial = evaluateReceivable({
      originalAmountCents: 250_000,
      paidAmountCents: 100_000,
      dueDate: "2026-10-30",
      currentDate: "2026-10-15",
    });
    expect(partial).toEqual({ balanceCents: 150_000, status: "PARCIAL", daysOverdue: 0 });

    const overdue = evaluateReceivable({
      originalAmountCents: 250_000,
      paidAmountCents: 100_000,
      dueDate: "2026-10-10",
      currentDate: "2026-10-15",
    });
    expect(overdue).toEqual({ balanceCents: 150_000, status: "VENCIDA", daysOverdue: 5 });

    const paid = evaluateReceivable({
      originalAmountCents: 250_000,
      paidAmountCents: 250_000,
      dueDate: "2026-10-10",
      currentDate: "2026-10-15",
    });
    expect(paid).toEqual({ balanceCents: 0, status: "PAGADA", daysOverdue: 0 });

    expect(applyReceivablePayment(150_000, 50_000)).toBe(100_000);
    expect(() => applyReceivablePayment(150_000, 150_001)).toThrow(DomainError);
    expect(() => applyReceivablePayment(150_000, 0)).toThrow(DomainError);
  });

  it("construye enlace https://wa.me con código 504 y mensaje codificado", () => {
    const url = buildWhatsAppReminderUrl({
      phone: "9988-7766",
      customerName: "Ferretería El Progreso",
      companyName: "Distribuidora La Ceiba, S. de R.L.",
      invoiceNumber: "000-001-01-00000012",
      balanceCents: 150_000,
      dueDate: "2026-10-20",
    });

    expect(url.startsWith("https://wa.me/50499887766?text=")).toBe(true);
    const decoded = decodeURIComponent(url.split("?text=")[1]!);
    expect(decoded).toContain("Ferretería El Progreso");
    expect(decoded).toContain("000-001-01-00000012");
    expect(decoded).toContain("L 1,500.00");
    expect(decoded).toContain("20/10/2026");

    expect(() =>
      buildWhatsAppReminderUrl({
        phone: "123",
        customerName: "Test",
        companyName: "Demo",
        invoiceNumber: "000-001-01-00000001",
        balanceCents: 1000,
        dueDate: "2026-10-20",
      }),
    ).toThrow(DomainError);
  });
});
