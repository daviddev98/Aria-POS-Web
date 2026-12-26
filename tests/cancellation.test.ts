import { describe, expect, it } from "vitest";
import { validateAndPrepareCancellation } from "@/domain/sar/cancellation";
import { validateCreditNote } from "@/domain/sar/credit-debit-notes";
import { DomainError } from "@/domain/sar/errors";

describe("cancellation (anulación art. 41 Acuerdo 481-2017)", () => {
  it("marca el documento como ANULADA, exige motivo y conserva el correlativo sin reutilizarlo", () => {
    const decision = validateAndPrepareCancellation(
      {
        id: "inv-1",
        documentTypeCode: "01",
        documentNumber: "000-001-01-00000005",
        correlative: 5,
        cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
        status: "EMITIDA",
      },
      "Error en RTN del cliente antes de entrega",
      new Date("2026-10-15T16:00:00.000Z"),
    );

    expect(decision.newStatus).toBe("ANULADA");
    expect(decision.correlativePreserved).toBe(true);
    expect(decision.documentNumber).toBe("000-001-01-00000005");
    expect(decision.reason).toBe("Error en RTN del cliente antes de entrega");
  });

  it("impide anular dos veces, exige motivo y bloquea notas sobre documento anulado", () => {
    expect(() =>
      validateAndPrepareCancellation(
        {
          id: "inv-1",
          documentTypeCode: "01",
          documentNumber: "000-001-01-00000005",
          correlative: 5,
          cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
          status: "ANULADA",
        },
        "Duplicado",
        new Date("2026-10-15T16:00:00.000Z"),
      ),
    ).toThrow(DomainError);

    expect(() =>
      validateAndPrepareCancellation(
        {
          id: "inv-1",
          documentTypeCode: "01",
          documentNumber: "000-001-01-00000005",
          correlative: 5,
          cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
          status: "EMITIDA",
        },
        "  ",
        new Date("2026-10-15T16:00:00.000Z"),
      ),
    ).toThrow(DomainError);

    const noteCheck = validateCreditNote({
      originInvoice: {
        id: "inv-1",
        documentNumber: "000-001-01-00000005",
        cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
        issueDate: "2026-10-15",
        status: "ANULADA",
        totalCents: 10_000,
        customerName: "Cliente Demo",
      },
      existingCreditNotesTotalCents: 0,
      noteTotalCents: 5_000,
      reason: "Devolución",
      emissionDate: "2026-10-15",
      caiAuthorization: null,
    });
    expect(noteCheck.valid).toBe(false);
    expect(noteCheck.issues.some((i) => i.code === "NOTE_REQUIRES_ISSUED_INVOICE")).toBe(true);
  });
});
