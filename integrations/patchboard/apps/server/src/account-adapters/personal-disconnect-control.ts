/**
 * Server-only receiving end for the optional committed OAuth Disconnect hint.
 * This module does not authenticate, authorize, read Page data, or mount a transport.
 */
import type { DatabaseSync } from "node:sqlite";
import type { VerifiedGrantReference } from "./grant-admission.ts";
import type { CommittedDisconnectNotice, CommittedDisconnectPort } from "./grant-write-drain.ts";

export type BoundPersonalGrant = VerifiedGrantReference & Readonly<{ grantVersion: number }>;
type Control = Readonly<{
  // Host-created closure for THIS connection. A synchronous true means the host
  // has retired this binding, not that any network packet was delivered.
  terminal: () => true;
  eof: () => void;
}>;
type Fault = "authority-unavailable" | "terminal-not-applied" | "eof-handler-failed";
type Entry = { grant: BoundPersonalGrant; control: Control; live: boolean };
export type PersonalDisconnectBinding = Readonly<{
  transportEof(): void;      // Plain EOF unless committed revocation can be independently verified.
  reconcile(): void;         // Trusted host can call after recovery or a missed hint.
  dispose(): void;           // Rebind/unmount: detach the OLD binding only; no notification.
}>;

export function createPersonalDisconnectConsumer(
  db: DatabaseSync, onFault?: (fault: Fault) => void
): CommittedDisconnectPort & Readonly<{
  bindVerified(grant: BoundPersonalGrant, control: Control): PersonalDisconnectBinding;
}> {
  const active = new Map<string, Set<Entry>>();
  const report = (fault: Fault) => { try { onFault?.(fault); } catch { /* diagnostic only */ } };
  function remove(e: Entry) {
    if (!e.live) return;
    e.live = false;
    const set = active.get(e.grant.id);
    set?.delete(e);
    if (!set?.size) active.delete(e.grant.id);
  }
  function finish(e: Entry, terminal: boolean) {
    if (!e.live) return;
    remove(e); // Prevent replay or a synchronously reentrant EOF from reversing the order.
    if (terminal) {
      try { if (e.control.terminal() !== true) report("terminal-not-applied"); }
      catch { report("terminal-not-applied"); }
    }
    try { e.control.eof(); } catch { report("eof-handler-failed"); }
  }
  function confirmed(e: Entry, hint?: CommittedDisconnectNotice): boolean {
    const g = e.grant, next = g.grantVersion + 1;
    if (hint && (hint.grantId !== g.id || hint.committedVersion !== next)) return false;
    try {
      // A lookup on the writing connection must not mistake an uncommitted row for a fact.
      if (db.isTransaction) { report("authority-unavailable"); return false; }
      const row = db.prepare(`SELECT g.revoked_at_ms AS revokedAt
        FROM patchboard_oauth_grant g
        WHERE g.id=? AND g.user_id=? AND g.client_id=? AND g.board_id=?
          AND g.grant_version=? AND g.revoked_at_ms IS NOT NULL
          AND EXISTS (SELECT 1 FROM patchboard_grant_revoke_receipt r
            WHERE r.grant_id=g.id AND r.committed_version=g.grant_version
              AND r.revoked_at_ms=g.revoked_at_ms)`)
        .get(g.id,g.userId,g.clientId,g.boardId,next) as { revokedAt: number } | undefined;
      return !!row && (!hint || hint.revokedAtMs === row.revokedAt);
    } catch { report("authority-unavailable"); return false; }
  }
  return {
    bindVerified(grant, control) {
      if (![grant.id,grant.userId,grant.clientId,grant.boardId].every(v => typeof v === "string" && v.length > 0) ||
          !Number.isSafeInteger(grant.grantVersion + 1) || !Number.isSafeInteger(grant.grantVersion) ||
          grant.grantVersion < 1) throw new Error("INVALID_VERIFIED_GRANT");
      const e: Entry = { grant: Object.freeze({ ...grant }), control: Object.freeze({ ...control }), live: true };
      let set = active.get(e.grant.id);
      if (!set) active.set(e.grant.id,set = new Set());
      set.add(e);
      const reconcile = () => { if (e.live && confirmed(e)) finish(e,true); };
      reconcile(); // Close race with a hint committed before registration.
      return Object.freeze({
        transportEof: () => { if (e.live) finish(e,confirmed(e)); },
        reconcile, dispose: () => remove(e)
      });
    },
    notifyCommittedDisconnect(notice) {
      for (const e of [...(active.get(notice.grantId) ?? [])])
        if (e.live && confirmed(e,notice)) finish(e,true);
    }
  };
}
