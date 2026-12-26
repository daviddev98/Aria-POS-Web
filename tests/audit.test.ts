import { describe, expect, it } from "vitest";
import {
  AUDIT_GENESIS_HASH,
  AuditChainEntry,
  createAuditEntry,
  verifyAuditChain,
} from "@/domain/sar/audit";

describe("audit (bitácora append-only con hash encadenado SHA-256)", () => {
  function buildSampleChain(): AuditChainEntry[] {
    const e1 = createAuditEntry({
      previousHash: AUDIT_GENESIS_HASH,
      sequence: 1,
      eventType: "CASH_SESSION_OPENED",
      entityType: "CashSession",
      entityId: "cs-1",
      payload: { openingFundCents: 100_000, cashier: "Ana" },
      createdAtIso: "2026-10-01T14:00:00.000Z",
    });

    const e2 = createAuditEntry({
      previousHash: e1.hash,
      sequence: 2,
      eventType: "INVOICE_ISSUED",
      entityType: "Invoice",
      entityId: "inv-1",
      payload: { documentNumber: "000-001-01-00000001", totalCents: 115_000 },
      createdAtIso: "2026-10-01T14:15:00.000Z",
    });

    const e3 = createAuditEntry({
      previousHash: e2.hash,
      sequence: 3,
      eventType: "INVOICE_CANCELLED",
      entityType: "Invoice",
      entityId: "inv-1",
      payload: { documentNumber: "000-001-01-00000001", reason: "Error de cliente" },
      createdAtIso: "2026-10-01T14:30:00.000Z",
    });

    return [e1, e2, e3];
  }

  it("valida una cadena íntegra y cadena vacía", () => {
    expect(verifyAuditChain([]).valid).toBe(true);

    const chain = buildSampleChain();
    const res = verifyAuditChain(chain);
    expect(res).toEqual({ valid: true, checkedCount: 3 });
  });

  it("detecta alteración de una entrada intermedia", () => {
    const chain = buildSampleChain();
    const tampered: AuditChainEntry[] = [
      chain[0]!,
      {
        ...chain[1]!,
        payload: { documentNumber: "000-001-01-00000001", totalCents: 100 }, // alterado!
      },
      chain[2]!,
    ];

    const res = verifyAuditChain(tampered);
    expect(res.valid).toBe(false);
    expect(res.brokenAtSequence).toBe(2);
  });

  it("detecta eliminación de una entrada intermedia", () => {
    const chain = buildSampleChain();
    const withDeletion = [chain[0]!, chain[2]!];

    const res = verifyAuditChain(withDeletion);
    expect(res.valid).toBe(false);
    expect(res.brokenAtSequence).toBe(3);
  });
});
