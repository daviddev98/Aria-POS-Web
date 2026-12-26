import {
  CaiAllocatorPort,
  FiscalCancellationResult,
  FiscalDocumentDraft,
  FiscalEmissionResult,
  FiscalEmitterAdapter,
  IssuedFiscalDocument,
} from "@/application/ports/fiscal-emitter";
import { Clock } from "@/application/ports/clock";
import { assertCanEmitWithCai, CaiThresholds } from "@/domain/sar/cai-authorization";
import { validateAndPrepareCancellation } from "@/domain/sar/cancellation";
import { formatDocumentNumber } from "@/domain/sar/document-number";
import { assertDocumentTypeAllowedForEmission } from "@/domain/sar/document-types";
import {
  assertValidInvoicePreEmission,
  DEFAULT_FISCAL_RULES_CONFIG,
  FiscalRulesConfig,
} from "@/domain/sar/invoice-rules";

export interface CaiLocalAdapterOptions {
  caiAllocator: CaiAllocatorPort;
  clock: Clock;
  fiscalConfig?: FiscalRulesConfig;
  caiThresholds?: CaiThresholds;
}

/**
 * Adaptador activo por defecto (Régimen de Facturación vigente con CAI, Acuerdo 481-2017).
 * Valida CAI, vigencia, rango y reglas pre-emisión, asigna el siguiente correlativo y
 * emite el documento fiscal. En anulación preserva el correlativo sin reutilizarlo.
 */
export class CaiLocalAdapter implements FiscalEmitterAdapter {
  public readonly mode = "CAI_LOCAL" as const;
  private readonly caiAllocator: CaiAllocatorPort;
  private readonly clock: Clock;
  private readonly fiscalConfig: FiscalRulesConfig;
  private readonly caiThresholds?: CaiThresholds;

  constructor(options: CaiLocalAdapterOptions) {
    this.caiAllocator = options.caiAllocator;
    this.clock = options.clock;
    this.fiscalConfig = options.fiscalConfig ?? DEFAULT_FISCAL_RULES_CONFIG;
    this.caiThresholds = options.caiThresholds;
  }

  async issue(document: FiscalDocumentDraft): Promise<FiscalEmissionResult> {
    const docTypeCode = assertDocumentTypeAllowedForEmission(document.documentTypeCode);
    const now = this.clock.now();

    const activeAuth = await this.caiAllocator.findActiveAuthorization(
      document.emissionPointId,
      docTypeCode,
    );

    if (docTypeCode === "01") {
      assertValidInvoicePreEmission(
        {
          documentTypeCode: docTypeCode,
          emissionDate: now,
          caiAuthorization: activeAuth,
          lineCount: document.lines.length,
          totalCents: document.totals.totalCents,
          exoneratedAmountCents: document.totals.exoneratedAmountCents,
          customerType: document.customer.customerType,
          customerName: document.customer.name,
          customerRtn: document.customer.rtn,
          customerIdType: document.customer.idType,
          customerIdNumber: document.customer.idNumber,
          exemptPurchaseOrderNumber: document.customer.exemptPurchaseOrderNumber,
          exoneratedRegistryCertificate: document.customer.exoneratedRegistryCertificate,
          sagRegistryNumber: document.customer.sagRegistryNumber,
          currency: document.currency,
          exchangeRate: document.exchangeRate,
        },
        {
          ...this.fiscalConfig,
          caiThresholds: this.caiThresholds ?? this.fiscalConfig.caiThresholds,
        },
      );
    }

    const evaluation = assertCanEmitWithCai(activeAuth, now, this.caiThresholds);
    const { allocatedCorrelative } = await this.caiAllocator.allocateNextCorrelative(
      activeAuth!.id,
      activeAuth!.nextCorrelative,
    );

    const documentNumber = formatDocumentNumber(
      activeAuth!.establishment,
      activeAuth!.emissionPoint,
      docTypeCode,
      allocatedCorrelative,
    );

    return {
      mode: this.mode,
      status: "EMITIDA",
      documentTypeCode: docTypeCode,
      documentNumber,
      correlative: allocatedCorrelative,
      caiAuthorizationId: activeAuth!.id,
      cai: activeAuth!.cai,
      rangeStartFormatted: evaluation.rangeStartFormatted,
      rangeEndFormatted: evaluation.rangeEndFormatted,
      expirationDateIso: evaluation.expirationDateIso,
      issuedAtIso: now.toISOString(),
    };
  }

  async cancel(document: IssuedFiscalDocument, reason: string): Promise<FiscalCancellationResult> {
    const decision = validateAndPrepareCancellation(document, reason, this.clock.now());
    return {
      mode: this.mode,
      documentId: decision.documentId,
      documentNumber: decision.documentNumber,
      status: decision.newStatus,
      correlativePreserved: true,
      reason: decision.reason,
      cancelledAtIso: decision.cancelledAtIso,
    };
  }
}
