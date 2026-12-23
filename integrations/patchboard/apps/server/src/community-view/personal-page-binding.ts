import type { Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { jazzCanvasStorageId } from "../canvas-entity-service.ts";
import {
  discoverCanonicalPageInTransaction, resolveCanonicalPageInTransaction,
  type CanonicalPageBinding, type CanonicalPageLocation,
} from "./canonical-page.ts";

type Reader = Pick<Db, "one" | "all">;
type ExistingBinding = CanonicalPageBinding & Readonly<{ expectedLifetimeId: string }>;
export type VerifiedPersonalPageBinding = CanonicalPageBinding & Readonly<{
  configEntityId: string;
  lifetimeId: string;
}>;

export class PageLifetimeUnavailable extends Error {
  constructor() { super("PAGE_LIFETIME_CHANGED"); this.name = "PageLifetimeUnavailable"; }
}
const uuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

/** Only for an existing server-owned binding. Call with the exact caller tx.
 * Never obtain expectedLifetimeId from request fields or infer it from whatever
 * generation is active today. This read does not mint a lifetime, authenticate
 * a grant or assert the separate membership epoch or Disconnect reservation. */
export async function readVerifiedPersonalPageBinding(
  tx: Reader, input: ExistingBinding,
): Promise<VerifiedPersonalPageBinding> {
  const { expectedLifetimeId } = input;
  if (!uuid(expectedLifetimeId)) throw new PageLifetimeUnavailable();
  const binding = await readCurrentCanonicalPageLifetime(tx, input);
  if (binding.lifetimeId !== expectedLifetimeId) throw new PageLifetimeUnavailable();
  return binding;
}

/** Observation only, NOT authorization or lifetime mint. First-party callers
 * must independently prove an existing private Board membership and check
 * the same generation again before returning data. MCP keeps the pinned
 * expectedLifetimeId guard above; it must not adopt a newer generation. */
export async function readCurrentCanonicalPageLifetime(
  tx: Reader, { accountId, boardId, layerId, pageId }: CanonicalPageBinding,
): Promise<VerifiedPersonalPageBinding> {
  const resolved = await resolveCanonicalPageInTransaction(tx, { accountId, boardId, layerId, pageId });
  return readResolvedLifetime(tx,{...resolved,layerId});
}

/** First-party discovery only. This is not a grant or an independent
 * authorization decision; the same trusted caller must check membership. */
export async function discoverCurrentCanonicalPageLifetime(
  tx: Reader, location: CanonicalPageLocation,
): Promise<VerifiedPersonalPageBinding> {
  const resolved = await discoverCanonicalPageInTransaction(tx,location);
  return readResolvedLifetime(tx,{...resolved,layerId:location.layerId});
}

async function readResolvedLifetime(tx: Reader, resolved: CanonicalPageBinding): Promise<VerifiedPersonalPageBinding> {
  // Only the sidecar join uses a Jazz row ID. Keep the original Page ID for
  // grants, settings, receipts and client addressing.
  const configEntityId = jazzCanvasStorageId(resolved.pageId);
  // Read retired rows too: an active row with an already used lifetime ID is
  // inconsistent, even when it is the only row matching active:true.
  const rows = await tx.all(app.pageConfigLifetimes.where({ boardId: resolved.boardId, configEntityId }));
  const seen = new Set<string>();
  let active: string | undefined;
  for (const row of rows) {
    if (row.boardId !== resolved.boardId || row.configEntityId !== configEntityId ||
        !uuid(row.lifetimeId) || typeof row.active !== "boolean" ||
        seen.has(row.lifetimeId.toLowerCase())) throw new PageLifetimeUnavailable();
    seen.add(row.lifetimeId.toLowerCase());
    if (row.active) {
      if (active !== undefined) throw new PageLifetimeUnavailable();
      active = row.lifetimeId;
    }
  }
  if (active === undefined) throw new PageLifetimeUnavailable();
  return Object.freeze({ ...resolved, configEntityId, lifetimeId: active });
}
