export type DomainErrorCode =
  | "INVALID_MONEY"
  | "INVALID_RTN"
  | "INVALID_CAI"
  | "INVALID_DOCUMENT_NUMBER"
  | "DOCUMENT_TYPE_FORBIDDEN_VIRTUAL_OFFICE"
  | "DOCUMENT_TYPE_NOT_IMPLEMENTED"
  | "CAI_NOT_FOUND"
  | "CAI_EXPIRED"
  | "CAI_RANGE_EXHAUSTED"
  | "CAI_CORRELATIVE_OUT_OF_RANGE"
  | "CAI_INACTIVE"
  | "CONSUMER_FINAL_THRESHOLD_EXCEEDED"
  | "MISSING_CUSTOMER_RTN"
  | "MISSING_CUSTOMER_NAME"
  | "MISSING_EXONERATION_DATA"
  | "EMPTY_INVOICE_LINES"
  | "INVALID_QUANTITY"
  | "INVALID_DISCOUNT"
  | "INVALID_EXCHANGE_RATE"
  | "NOTE_REQUIRES_ISSUED_INVOICE"
  | "NOTE_EXCEEDS_CREDITABLE_BALANCE"
  | "NOTE_MISSING_REASON"
  | "NOTE_MISSING_ORIGIN_REFERENCE"
  | "NOTE_INVALID_AMOUNT"
  | "DOCUMENT_ALREADY_CANCELLED"
  | "CANCELLATION_REASON_REQUIRED"
  | "INSUFFICIENT_PAYMENT"
  | "INVALID_PAYMENT_AMOUNT"
  | "CASH_SESSION_ALREADY_OPEN"
  | "CASH_SESSION_CLOSED"
  | "RECEIVABLE_PAYMENT_EXCEEDS_BALANCE"
  | "INVALID_RECEIVABLE_PAYMENT"
  | "PAYABLE_PAYMENT_EXCEEDS_BALANCE"
  | "PAYABLE_ALREADY_EXISTS"
  | "ASSET_ALREADY_DISPOSED"
  | "INVALID_ASSET_PARAMETERS"
  | "BANK_ACCOUNT_NOT_FOUND"
  | "BANK_ACCOUNT_INACTIVE"
  | "INVALID_BANK_TRANSACTION"
  | "BANK_TRANSACTION_ALREADY_VOIDED"
  | "BANK_TRANSFER_SAME_ACCOUNT"
  | "USER_EMAIL_ALREADY_EXISTS"
  | "LAST_ACTIVE_ADMIN_REQUIRED"
  | "USER_NOT_FOUND"
  | "INSUFFICIENT_STOCK"
  | "SAR_ELECTRONIC_PENDING"
  | "VALIDATION_ERROR";

export interface ValidationIssue {
  field: string;
  code: DomainErrorCode;
  message: string;
}

export class DomainError extends Error {
  public readonly code: DomainErrorCode;
  public readonly field?: string;
  public readonly issues?: readonly ValidationIssue[];

  constructor(
    code: DomainErrorCode,
    message: string,
    options?: { field?: string; issues?: readonly ValidationIssue[] },
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.field = options?.field;
    this.issues = options?.issues;
  }
}
