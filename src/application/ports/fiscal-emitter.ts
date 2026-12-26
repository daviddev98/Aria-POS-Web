import { CaiAuthorizationState } from "@/domain/sar/cai-authorization";
import { FiscalDocumentStatus } from "@/domain/sar/credit-debit-notes";
import { CalculatedInvoiceLine, InvoiceTaxBreakdown } from "@/domain/sar/invoice-calculator";
import { CustomerFiscalType } from "@/domain/sar/invoice-rules";

export type FiscalMode = "CAI_LOCAL" | "SAR_ELECTRONIC_739_2026";

export interface FiscalEmitterCompanySnapshot {
  rtn: string;
  legalName: string;
  tradeName: string;
  headquartersAddress: string;
  establishmentCode: string;
  establishmentAddress: string;
  emissionPointCode: string;
  phone: string;
  email: string;
  emissionModality: "AUTOIMPRESOR" | "IMPRENTA";
  printerName?: string | null;
  printerRtn?: string | null;
  printerCertificate?: string | null;
}

export interface FiscalCustomerSnapshot {
  customerType: CustomerFiscalType;
  name: string;
  rtn?: string | null;
  idType?: string | null;
  idNumber?: string | null;
  address?: string | null;
  exemptPurchaseOrderNumber?: string | null;
  exoneratedRegistryCertificate?: string | null;
  sagRegistryNumber?: string | null;
}

export interface FiscalDocumentDraft {
  documentTypeCode: string;
  emissionPointId: string;
  company: FiscalEmitterCompanySnapshot;
  customer: FiscalCustomerSnapshot;
  lines: readonly CalculatedInvoiceLine[];
  totals: InvoiceTaxBreakdown;
  amountInWords: string;
  currency: string;
  exchangeRate?: number | null;
  hasElectronicPayment: boolean;
  originReference?: {
    documentNumber: string;
    cai: string;
    issueDateIso: string;
    reason: string;
  };
}

export interface FiscalEmissionResult {
  mode: FiscalMode;
  status: "EMITIDA";
  documentTypeCode: "01" | "07" | "08";
  documentNumber: string;
  correlative: number;
  caiAuthorizationId: string;
  cai: string;
  rangeStartFormatted: string;
  rangeEndFormatted: string;
  expirationDateIso: string;
  issuedAtIso: string;
}

export interface IssuedFiscalDocument {
  id: string;
  documentTypeCode: "01" | "07" | "08";
  documentNumber: string;
  correlative: number;
  cai: string;
  status: FiscalDocumentStatus;
  issuedAtIso: string;
  issuerRtn: string;
  issuerLegalName: string;
  caee?: string | null;
}

export interface FiscalCancellationResult {
  mode: FiscalMode;
  documentId: string;
  documentNumber: string;
  status: "ANULADA";
  correlativePreserved: true;
  reason: string;
  cancelledAtIso: string;
}

export interface CaiAllocatorPort {
  findActiveAuthorization(
    emissionPointId: string,
    documentTypeCode: string,
  ): Promise<CaiAuthorizationState | null>;
  allocateNextCorrelative(
    authorizationId: string,
    expectedNextCorrelative: number,
  ): Promise<{ allocatedCorrelative: number; updatedAuth: CaiAuthorizationState }>;
}

export interface FiscalEmitterAdapter {
  readonly mode: FiscalMode;
  issue(document: FiscalDocumentDraft): Promise<FiscalEmissionResult>;
  cancel(document: IssuedFiscalDocument, reason: string): Promise<FiscalCancellationResult>;
}
