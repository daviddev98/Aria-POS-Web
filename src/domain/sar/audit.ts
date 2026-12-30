import { createHash } from "node:crypto";

export const AUDIT_GENESIS_HASH = "GENESIS";

export type AuditEventType =
  | "INVOICE_ISSUED"
  | "INVOICE_CANCELLED"
  | "CREDIT_NOTE_ISSUED"
  | "DEBIT_NOTE_ISSUED"
  | "CAI_CREATED"
  | "CAI_UPDATED"
  | "CASH_SESSION_OPENED"
  | "CASH_SESSION_CLOSED"
  | "CASH_MOVEMENT_RECORDED"
  | "RECEIVABLE_PAYMENT_RECORDED"
  | "PAYABLE_CREATED"
  | "PAYABLE_PAYMENT_RECORDED"
  | "FIXED_ASSET_CREATED"
  | "FIXED_ASSET_DISPOSED"
  | "ACCOUNTING_CONFIG_UPDATED"
  | "BANK_ACCOUNT_CREATED"
  | "BANK_ACCOUNT_TOGGLED"
  | "BANK_TRANSACTION_RECORDED"
  | "BANK_TRANSACTION_VOIDED"
  | "BANK_TRANSFER_RECORDED"
  | "BANK_RECONCILIATION_SAVED"
  | "GENERAL_SETTINGS_UPDATED"
  | "MODULE_VISIBILITY_UPDATED"
  | "USER_CREATED"
  | "USER_UPDATED"
  | "USER_STATUS_TOGGLED"
  | "JOURNAL_ENTRY_CREATED"
  | "JOURNAL_ENTRY_POSTED"
  | "JOURNAL_ENTRY_REVERSED"
  | "JOURNAL_ENTRY_VOIDED"
  | "FLEET_UNIT_CREATED"
  | "FLEET_UNIT_UPDATED"
  | "FLEET_MAINTENANCE_CREATED"
  | "FLEET_MAINTENANCE_STATUS_UPDATED"
  | "FLEET_TRIP_CREATED"
  | "FLEET_EXPENSE_RECORDED"
  | "PRODUCT_BARCODE_UPDATED"
  | "PURCHASE_RECORDED"
  | "FISCAL_CONFIG_UPDATED"
  | "ELECTRONIC_EMISSION_ATTEMPTED";

export interface AuditChainEntry {
  sequence: number;
  eventType: AuditEventType | string;
  entityType: string;
  entityId: string;
  payload: unknown;
  previousHash: string;
  hash: string;
  createdAtIso: string;
  actorUserId?: string | null;
  actorName?: string | null;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenAtSequence?: number;
  reason?: string;
}

/**
 * Serializa cualquier valor JSON en forma canónica determinista (claves ordenadas).
 */
export function canonicalizePayload(value: unknown): string {
  if (value === null || value === undefined) {
    return "null";
  }
  if (typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizePayload(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const pairs = keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalizePayload(obj[k])}`);
  return `{${pairs.join(",")}}`;
}

/**
 * Calcula SHA-256(hashAnterior + secuencia + tipo + payloadCanonico + fecha).
 */
export function computeAuditEntryHash(input: {
  previousHash: string;
  sequence: number;
  eventType: string;
  payload: unknown;
  createdAtIso: string;
}): string {
  const canonicalPayload = canonicalizePayload(input.payload);
  const raw = `${input.previousHash}|${input.sequence}|${input.eventType}|${canonicalPayload}|${input.createdAtIso}`;
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

export function createAuditEntry(input: {
  previousHash: string;
  sequence: number;
  eventType: AuditEventType;
  entityType: string;
  entityId: string;
  payload: unknown;
  createdAtIso: string;
  actorUserId?: string | null;
  actorName?: string | null;
}): AuditChainEntry {
  const hash = computeAuditEntryHash({
    previousHash: input.previousHash,
    sequence: input.sequence,
    eventType: input.eventType,
    payload: input.payload,
    createdAtIso: input.createdAtIso,
  });

  return {
    ...input,
    hash,
  };
}

/**
 * Verifica la integridad completa de la cadena append-only de auditoría fiscal.
 * Detecta alteraciones de contenido, desorden o eliminación de entradas intermedias.
 */
export function verifyAuditChain(
  entries: readonly AuditChainEntry[],
): AuditChainVerificationResult {
  if (entries.length === 0) {
    return { valid: true, checkedCount: 0 };
  }

  let expectedPreviousHash = AUDIT_GENESIS_HASH;
  let expectedSequence = 1;

  for (const entry of entries) {
    if (entry.sequence !== expectedSequence) {
      return {
        valid: false,
        checkedCount: expectedSequence - 1,
        brokenAtSequence: entry.sequence,
        reason: `Secuencia discontinua: se esperaba #${expectedSequence} pero se encontró #${entry.sequence} (posible eliminación de registro).`,
      };
    }

    if (entry.previousHash !== expectedPreviousHash) {
      return {
        valid: false,
        checkedCount: expectedSequence - 1,
        brokenAtSequence: entry.sequence,
        reason: `El enlace hash anterior de la entrada #${entry.sequence} no coincide con la entrada previa.`,
      };
    }

    const recomputedHash = computeAuditEntryHash({
      previousHash: entry.previousHash,
      sequence: entry.sequence,
      eventType: entry.eventType,
      payload: entry.payload,
      createdAtIso: entry.createdAtIso,
    });

    if (recomputedHash !== entry.hash) {
      return {
        valid: false,
        checkedCount: expectedSequence - 1,
        brokenAtSequence: entry.sequence,
        reason: `El hash SHA-256 de la entrada #${entry.sequence} no coincide (posible alteración de datos).`,
      };
    }

    expectedPreviousHash = entry.hash;
    expectedSequence += 1;
  }

  return {
    valid: true,
    checkedCount: entries.length,
  };
}
