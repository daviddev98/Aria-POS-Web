import { AuditLogView } from "@/components/audit/audit-log-view";
import { verifyDatabaseAuditChain } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const [entries, initialVerification] = await Promise.all([
    prisma.auditLogEntry.findMany({
      orderBy: { sequence: "desc" },
      take: 200,
    }),
    verifyDatabaseAuditChain(prisma),
  ]);

  return (
    <AuditLogView
      initialVerification={initialVerification}
      entries={entries.map((e) => ({
        id: e.id,
        sequence: e.sequence,
        eventType: e.eventType,
        entityType: e.entityType,
        entityId: e.entityId,
        payloadJson: e.payloadJson,
        previousHash: e.previousHash,
        hash: e.hash,
        createdAtIso: e.createdAtIso,
        actorName: e.actorName,
      }))}
    />
  );
}
