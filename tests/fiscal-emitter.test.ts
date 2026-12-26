import { describe, expect, it } from "vitest";
import { FixedClock } from "@/application/ports/clock";
import { CaiAllocatorPort, FiscalDocumentDraft } from "@/application/ports/fiscal-emitter";
import { CaiAuthorizationState } from "@/domain/sar/cai-authorization";
import { DomainError } from "@/domain/sar/errors";
import { calculateInvoiceTotals } from "@/domain/sar/invoice-calculator";
import { amountInWordsLempiras } from "@/domain/sar/amount-in-words";
import { CaiLocalAdapter } from "@/infrastructure/fiscal/cai-local-adapter";
import { createFiscalEmitter } from "@/infrastructure/fiscal/fiscal-emitter";
import {
  SAR_ELECTRONIC_PENDING_MESSAGE,
  SarElectronicInvoiceAdapter,
} from "@/infrastructure/fiscal/sar-electronic-invoice-adapter";

class InMemoryCaiAllocator implements CaiAllocatorPort {
  private readonly items = new Map<string, CaiAuthorizationState>();

  constructor(initial: CaiAuthorizationState[]) {
    for (const auth of initial) {
      this.items.set(auth.id, { ...auth });
    }
  }

  async findActiveAuthorization(
    _emissionPointId: string,
    documentTypeCode: string,
  ): Promise<CaiAuthorizationState | null> {
    for (const item of this.items.values()) {
      if (item.documentTypeCode === documentTypeCode && item.isActive) {
        return { ...item };
      }
    }
    return null;
  }

  async allocateNextCorrelative(
    authorizationId: string,
    expectedNextCorrelative: number,
  ): Promise<{ allocatedCorrelative: number; updatedAuth: CaiAuthorizationState }> {
    const auth = this.items.get(authorizationId);
    if (!auth || auth.nextCorrelative !== expectedNextCorrelative) {
      throw new Error("Conflicto de concurrencia en correlativo");
    }
    const allocated = auth.nextCorrelative;
    const updated: CaiAuthorizationState = { ...auth, nextCorrelative: allocated + 1 };
    this.items.set(authorizationId, updated);
    return { allocatedCorrelative: allocated, updatedAuth: { ...updated } };
  }
}

function createSampleDraft(): FiscalDocumentDraft {
  const calc = calculateInvoiceTotals([
    {
      sku: "FER-001",
      description: "Martillo de uña 16 oz",
      quantity: 2,
      unitPriceCents: 20_000,
      taxTreatment: "GRAVADO_15",
      priceIncludesIsv: false,
    },
  ]);

  return {
    documentTypeCode: "01",
    emissionPointId: "ep-1",
    company: {
      rtn: "08019026123456",
      legalName: "Distribuidora La Ceiba, S. de R.L.",
      tradeName: "Distribuidora La Ceiba",
      headquartersAddress: "Col. Palmira, Tegucigalpa, M.D.C.",
      establishmentCode: "000",
      establishmentAddress: "Col. Palmira, Tegucigalpa, M.D.C.",
      emissionPointCode: "001",
      phone: "2234-5678",
      email: "facturacion@laceiba.hn",
      emissionModality: "AUTOIMPRESOR",
    },
    customer: {
      customerType: "CONSUMIDOR_FINAL",
      name: "CONSUMIDOR FINAL",
    },
    lines: calc.lines,
    totals: calc.totals,
    amountInWords: amountInWordsLempiras(calc.totals.totalCents),
    currency: "HNL",
    hasElectronicPayment: false,
  };
}

describe("fiscal-emitter (Strategy/Adapter CAI_LOCAL y stub Acuerdo 739-2026)", () => {
  it("CaiLocalAdapter emite documentos con correlativos consecutivos y bloquea al vencer el CAI", async () => {
    const allocator = new InMemoryCaiAllocator([
      {
        id: "cai-01",
        cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
        establishment: "000",
        emissionPoint: "001",
        documentTypeCode: "01",
        rangeStart: 1,
        rangeEnd: 100,
        nextCorrelative: 1,
        expirationDate: "2026-10-31",
        isActive: true,
      },
    ]);
    const clock = new FixedClock("2026-10-15T16:00:00.000Z");
    const adapter = new CaiLocalAdapter({ caiAllocator: allocator, clock });

    const first = await adapter.issue(createSampleDraft());
    const second = await adapter.issue(createSampleDraft());

    expect(first.documentNumber).toBe("000-001-01-00000001");
    expect(second.documentNumber).toBe("000-001-01-00000002");

    // Anular conserva el correlativo; el siguiente emitido debe ser 3
    const cancelled = await adapter.cancel(
      {
        id: "inv-1",
        documentTypeCode: "01",
        documentNumber: first.documentNumber,
        correlative: first.correlative,
        cai: first.cai,
        status: "EMITIDA",
        issuedAtIso: first.issuedAtIso,
        issuerRtn: "08019026123456",
        issuerLegalName: "Distribuidora La Ceiba, S. de R.L.",
      },
      "Error de facturación",
    );
    expect(cancelled.status).toBe("ANULADA");
    expect(cancelled.correlativePreserved).toBe(true);

    const third = await adapter.issue(createSampleDraft());
    expect(third.documentNumber).toBe("000-001-01-00000003");

    // Avanzar el reloj después del vencimiento del CAI -> bloquea
    clock.set("2026-11-01T16:00:00.000Z");
    await expect(adapter.issue(createSampleDraft())).rejects.toMatchObject({
      code: "CAI_EXPIRED",
    });
  });

  it("SarElectronicInvoiceAdapter rechaza emisión/anulación con error pendiente y genera borrador NO_OFICIAL", async () => {
    const adapter = new SarElectronicInvoiceAdapter();
    expect(adapter.mode).toBe("SAR_ELECTRONIC_739_2026");

    await expect(adapter.issue(createSampleDraft())).rejects.toThrowError(
      SAR_ELECTRONIC_PENDING_MESSAGE,
    );

    await expect(
      adapter.cancel(
        {
          id: "inv-1",
          documentTypeCode: "01",
          documentNumber: "000-001-01-00000001",
          correlative: 1,
          cai: "19AB25-ED1000-1D76E0-632D08-14ACAF-9D",
          status: "EMITIDA",
          issuedAtIso: "2026-10-15T16:00:00.000Z",
          issuerRtn: "08019026123456",
          issuerLegalName: "Distribuidora La Ceiba, S. de R.L.",
        },
        "Prueba",
      ),
    ).rejects.toBeInstanceOf(DomainError);

    const draftJson = adapter.buildDraftJson(createSampleDraft(), {
      generatedAtIso: "2026-10-15T16:00:00.000Z",
      documentNumber: "000-001-01-00000001",
    });

    expect(draftJson.schemaStatus).toBe("NO_OFICIAL");
    expect(draftJson.acuerdo739Placeholders.caee.status).toBe("PENDIENTE_PROTOCOLO_SAR");
    expect(draftJson.acuerdo739Placeholders.sarPortalQueryUrl.value).toBeNull();
    expect(draftJson.acuerdo739Placeholders.transmissionMaxHours).toBe(24);
  });

  it("createFiscalEmitter selecciona CAI_LOCAL por defecto y SAR_ELECTRONIC_739_2026 si se configura", () => {
    const allocator = new InMemoryCaiAllocator([]);
    const clock = new FixedClock("2026-10-15T16:00:00.000Z");

    const def = createFiscalEmitter({ caiAllocator: allocator, clock });
    expect(def.mode).toBe("CAI_LOCAL");

    const elec = createFiscalEmitter({
      mode: "SAR_ELECTRONIC_739_2026",
      caiAllocator: allocator,
      clock,
    });
    expect(elec.mode).toBe("SAR_ELECTRONIC_739_2026");
  });
});
