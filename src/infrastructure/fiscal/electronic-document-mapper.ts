import { FiscalDocumentDraft, IssuedFiscalDocument } from "@/application/ports/fiscal-emitter";
import { getDocumentTypeDefinition } from "@/domain/sar/document-types";
import { SAR_INVOICE_LABELS } from "@/domain/sar/labels";
import { formatPlainDecimal } from "@/domain/sar/money";

export interface ElectronicDocumentDraft739 {
  readonly schemaStatus: "NO_OFICIAL";
  readonly normativeReference: string;
  readonly disclaimer: string;
  readonly generatedAtIso: string;
  readonly document: {
    documentTypeCode: string;
    documentTypeName: string;
    documentNumber: string | null;
    currency: string;
    exchangeRate: number | null;
    hasElectronicPayment: boolean;
    originReference: FiscalDocumentDraft["originReference"] | null;
  };
  readonly issuer: {
    rtn: string;
    legalName: string;
    tradeName: string;
    headquartersAddress: string;
    establishmentCode: string;
    establishmentAddress: string;
    emissionPointCode: string;
    phone: string;
    email: string;
  };
  readonly recipient: FiscalDocumentDraft["customer"];
  readonly lines: ReadonlyArray<{
    sku: string | null;
    description: string;
    quantity: string;
    unitPrice: string;
    taxTreatment: string;
    discount: string;
    netBase: string;
    isv: string;
    lineTotal: string;
  }>;
  readonly totals: {
    discountsAndRebates: string;
    subtotal: string;
    exoneratedAmount: string;
    exemptAmount: string;
    zeroRateAmount: string;
    taxableBase15: string;
    taxableBase18: string;
    isv15: string;
    isv18: string;
    totalTax: string;
    total: string;
    amountInWords: string;
  };
  readonly acuerdo739Placeholders: {
    transmissionMaxHours: 24;
    advancedElectronicSignature: {
      status: "PENDIENTE_PROTOCOLO_SAR";
      value: null;
    };
    caee: {
      status: "PENDIENTE_PROTOCOLO_SAR";
      value: null;
      issuerMode: "SISTEMA_PROPIO_O_PSE_POR_DEFINIR";
    };
    sarPortalQueryUrl: {
      status: "PENDIENTE_PROTOCOLO_SAR";
      value: null;
    };
    graphicRepresentationLegend: string;
  };
}

export interface ElectronicCancellationDraft739 {
  readonly schemaStatus: "NO_OFICIAL";
  readonly normativeReference: string;
  readonly disclaimer: string;
  readonly transmissionMaxHours: 24;
  readonly cancelledDocument: {
    documentNumber: string;
    issuerRtn: string;
    issuerLegalName: string;
    cai: string;
    caee: string | null;
    cancellationReason: string;
    cancellationDateIso: string;
  };
  readonly advancedElectronicSignature: {
    status: "PENDIENTE_PROTOCOLO_SAR";
    value: null;
  };
}

/**
 * Mapeador interno de borrador JSON para preparación del Acuerdo 739-2026 (art. 54-A y 58).
 * IMPORTANTE: NO es un JSON Schema oficial del SAR ni contiene URLs, algoritmos ni catálogos inventados.
 */
export class ElectronicDocumentMapper {
  mapToDraftJson(
    draft: FiscalDocumentDraft,
    options: { generatedAtIso: string; documentNumber?: string | null },
  ): ElectronicDocumentDraft739 {
    const def = getDocumentTypeDefinition(draft.documentTypeCode);

    return {
      schemaStatus: "NO_OFICIAL",
      normativeReference:
        "Acuerdo 739-2026 (La Gaceta No. 37,314, vigente desde 6 de enero de 2027) — Arts. 35-A, 35-B, 54, 54-A y 58",
      disclaimer:
        "BORRADOR INTERNO NO OFICIAL. El SAR aún no ha publicado el JSON Schema oficial, los catálogos, el algoritmo del CAEE ni los endpoints de la API.",
      generatedAtIso: options.generatedAtIso,
      document: {
        documentTypeCode: draft.documentTypeCode,
        documentTypeName: def?.name ?? "Documento Fiscal",
        documentNumber: options.documentNumber ?? null,
        currency: draft.currency,
        exchangeRate: draft.exchangeRate ?? null,
        hasElectronicPayment: draft.hasElectronicPayment,
        originReference: draft.originReference ?? null,
      },
      issuer: {
        rtn: draft.company.rtn,
        legalName: draft.company.legalName,
        tradeName: draft.company.tradeName,
        headquartersAddress: draft.company.headquartersAddress,
        establishmentCode: draft.company.establishmentCode,
        establishmentAddress: draft.company.establishmentAddress,
        emissionPointCode: draft.company.emissionPointCode,
        phone: draft.company.phone,
        email: draft.company.email,
      },
      recipient: draft.customer,
      lines: draft.lines.map((line) => ({
        sku: line.sku ?? null,
        description: line.description,
        quantity: line.quantity,
        unitPrice: formatPlainDecimal(line.unitPriceCents),
        taxTreatment: line.taxTreatment,
        discount: formatPlainDecimal(line.totalDiscountCents),
        netBase: formatPlainDecimal(line.netBaseCents),
        isv: formatPlainDecimal(line.lineIsvCents),
        lineTotal: formatPlainDecimal(line.lineTotalCents),
      })),
      totals: {
        discountsAndRebates: formatPlainDecimal(draft.totals.discountsAndRebatesCents),
        subtotal: formatPlainDecimal(draft.totals.subtotalCents),
        exoneratedAmount: formatPlainDecimal(draft.totals.exoneratedAmountCents),
        exemptAmount: formatPlainDecimal(draft.totals.exemptAmountCents),
        zeroRateAmount: formatPlainDecimal(draft.totals.zeroRateAmountCents),
        taxableBase15: formatPlainDecimal(draft.totals.taxableBase15Cents),
        taxableBase18: formatPlainDecimal(draft.totals.taxableBase18Cents),
        isv15: formatPlainDecimal(draft.totals.isv15Cents),
        isv18: formatPlainDecimal(draft.totals.isv18Cents),
        totalTax: formatPlainDecimal(draft.totals.totalTaxCents),
        total: formatPlainDecimal(draft.totals.totalCents),
        amountInWords: draft.amountInWords,
      },
      acuerdo739Placeholders: {
        transmissionMaxHours: 24,
        advancedElectronicSignature: {
          status: "PENDIENTE_PROTOCOLO_SAR",
          value: null,
        },
        caee: {
          status: "PENDIENTE_PROTOCOLO_SAR",
          value: null,
          issuerMode: "SISTEMA_PROPIO_O_PSE_POR_DEFINIR",
        },
        sarPortalQueryUrl: {
          status: "PENDIENTE_PROTOCOLO_SAR",
          value: null,
        },
        graphicRepresentationLegend: SAR_INVOICE_LABELS.electronicGraphicLegend739,
      },
    };
  }

  mapCancellationDraftJson(
    document: IssuedFiscalDocument,
    reason: string,
    cancelledAtIso: string,
  ): ElectronicCancellationDraft739 {
    return {
      schemaStatus: "NO_OFICIAL",
      normativeReference: "Acuerdo 739-2026, art. 41 — Documento Electrónico de Anulación",
      disclaimer:
        "BORRADOR INTERNO NO OFICIAL. Pendiente de protocolos técnicos y endpoints oficiales del SAR.",
      transmissionMaxHours: 24,
      cancelledDocument: {
        documentNumber: document.documentNumber,
        issuerRtn: document.issuerRtn,
        issuerLegalName: document.issuerLegalName,
        cai: document.cai,
        caee: document.caee ?? null,
        cancellationReason: reason,
        cancellationDateIso: cancelledAtIso,
      },
      advancedElectronicSignature: {
        status: "PENDIENTE_PROTOCOLO_SAR",
        value: null,
      },
    };
  }
}
