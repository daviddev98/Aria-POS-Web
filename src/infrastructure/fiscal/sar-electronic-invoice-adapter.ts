import {
  FiscalCancellationResult,
  FiscalDocumentDraft,
  FiscalEmissionResult,
  FiscalEmitterAdapter,
  IssuedFiscalDocument,
} from "@/application/ports/fiscal-emitter";
import { DomainError } from "@/domain/sar/errors";
import {
  ElectronicDocumentDraft739,
  ElectronicDocumentMapper,
} from "./electronic-document-mapper";

export const SAR_ELECTRONIC_PENDING_MESSAGE =
  "Pendiente: el SAR no ha publicado los protocolos técnicos del Acuerdo 739-2026";

/**
 * Stub preparado para la futura incorporación gradual a los Sistemas de Autorización
 * de Emisión Electrónica (Acuerdo 739-2026).
 * No realiza llamadas de red ni inventa endpoints, esquemas ni algoritmos del SAR.
 */
export class SarElectronicInvoiceAdapter implements FiscalEmitterAdapter {
  public readonly mode = "SAR_ELECTRONIC_739_2026" as const;
  private readonly mapper: ElectronicDocumentMapper;

  constructor(mapper: ElectronicDocumentMapper = new ElectronicDocumentMapper()) {
    this.mapper = mapper;
  }

  async issue(_document: FiscalDocumentDraft): Promise<FiscalEmissionResult> {
    throw new DomainError("SAR_ELECTRONIC_PENDING", SAR_ELECTRONIC_PENDING_MESSAGE);
  }

  async cancel(_document: IssuedFiscalDocument, _reason: string): Promise<FiscalCancellationResult> {
    throw new DomainError("SAR_ELECTRONIC_PENDING", SAR_ELECTRONIC_PENDING_MESSAGE);
  }

  buildDraftJson(
    document: FiscalDocumentDraft,
    options: { generatedAtIso: string; documentNumber?: string | null },
  ): ElectronicDocumentDraft739 {
    return this.mapper.mapToDraftJson(document, options);
  }
}
