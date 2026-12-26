import { Prisma, PrismaClient } from "@prisma/client";
import {
  AUDIT_GENESIS_HASH,
  AuditChainEntry,
  AuditChainVerificationResult,
  AuditEventType,
  createAuditEntry,
  verifyAuditChain,
} from "@/domain/sar/audit";

type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

export interface AppendAuditInput {
  eventType: AuditEventType;
  entityType: string;
  entityId: string;
  payload: unknown;
  createdAt: Date;
  actorUserId?: string | null;
  actorName?: string | null;
}

/**
 * Escritor append-only para la bitácora fiscal inmutable.
 * Nunca se exponen operaciones de edición ni eliminación.
 */
export async function appendAuditEntry(
  db: PrismaExecutor,
  input: AppendAuditInput,
): Promise<AuditChainEntry> {
  const last = await db.auditLogEntry.findFirst({
    orderBy: { sequence: "desc" },
  });

  const previousHash = last ? last.hash : AUDIT_GENESIS_HASH;
  const sequence = last ? last.sequence + 1 : 1;

  const entry = createAuditEntry({
    previousHash,
    sequence,
    eventType: input.eventType,
    entityType: input.entityType,
    entityId: input.entityId,
    payload: input.payload,
    createdAtIso: input.createdAt.toISOString(),
    actorUserId: input.actorUserId ?? null,
    actorName: input.actorName ?? null,
  });

  await db.auditLogEntry.create({
    data: {
      sequence: entry.sequence,
      eventType: entry.eventType,
      entityType: entry.entityType,
      entityId: entry.entityId,
      payloadJson: JSON.stringify(entry.payload),
      previousHash: entry.previousHash,
      hash: entry.hash,
      createdAtIso: entry.createdAtIso,
      actorUserId: entry.actorUserId ?? null,
      actorName: entry.actorName ?? null,
    },
  });

  return entry;
}

export async function verifyDatabaseAuditChain(
  db: PrismaExecutor,
): Promise<AuditChainVerificationResult> {
  const rows = await db.auditLogEntry.findMany({
    orderBy: { sequence: "asc" },
  });

  const entries: AuditChainEntry[] = rows.map((row) => ({
    sequence: row.sequence,
    eventType: row.eventType,
    entityType: row.entityType,
    entityId: row.entityId,
    payload: JSON.parse(row.payloadJson) as unknown,
    previousHash: row.previousHash,
    hash: row.hash,
    createdAtIso: row.createdAtIso,
    actorUserId: row.actorUserId,
    actorName: row.actorName,
  }));

  return verifyAuditChain(entries);
}
