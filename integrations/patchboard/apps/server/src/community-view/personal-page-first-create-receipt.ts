import { z } from "zod";
import { batchEntityMetadata, batchRequestId, canvasBatchIdentity } from "../canvas-batch-command.ts";
import { canvasEntityIdPattern } from "../canvas-entity-service.ts";

const operation = "create_community_page";
const originalPageId = z.string().regex(/^[0-9a-f]{32}$/);
const layerId = z.string().regex(canvasEntityIdPattern).nullable();
const commandSchema = z.object({
  board_id: z.string().uuid(),
  layer_id: layerId,
  markdown: z.string().max(16_000),
  request_id: batchRequestId,
}).strict();

const singleBirth = batchEntityMetadata.extend({
  id: originalPageId,
  version: z.literal(1),
  layerId,
  lifetimeId: z.string().uuid(),
}).strict();
const storedReceipt = z.object({
  id: z.string().uuid(),
  boardId: z.string().uuid(),
  actorId: z.string().uuid(),
  requestId: batchRequestId,
  operation: z.string(),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  committedEntities: z.unknown(),
});

/** Pure data contract. The caller must supply its server-derived actor and
 * canonical original Page ID; the request body cannot choose either value.
 * The existing receipt namespace still rejects cross-operation request reuse. */
export function pageFirstCreateIdentity(
  verifiedBoardActorId: string, canonicalPageId: string, rawCommand: unknown,
) {
  const actorId = z.string().uuid().parse(verifiedBoardActorId);
  const pageId = originalPageId.parse(canonicalPageId);
  const command = commandSchema.parse(rawCommand);
  const identity = canvasBatchIdentity(operation, command.board_id, actorId, command.request_id, {
    pageId, layerId: command.layer_id, markdown: command.markdown,
  });
  return Object.freeze({ ...identity, pageId, layerId: command.layer_id });
}

type Identity = ReturnType<typeof pageFirstCreateIdentity>;
type Birth = z.infer<typeof singleBirth>;

/** Values shaped for an existing canvasBatchReceipts insert. Intended for
 * the caller's atomic first-create transaction, never as proof on their own. */
export function projectPageFirstCreateReceipt(identity: Identity, rawBirth: unknown) {
  const birth = singleBirth.parse(rawBirth);
  if (!matchesBirth(identity, birth)) throw new TypeError("Page birth identity mismatch");
  return {
    id: identity.receiptId,
    boardId: identity.boardId,
    actorId: identity.actorId,
    requestId: identity.requestId,
    operation,
    fingerprint: identity.fingerprint,
    committedEntities: [birth],
  };
}

function matchesBirth(identity: Identity, birth: Birth) {
  return birth.id === identity.pageId && birth.updatedBy === identity.actorId &&
    birth.layerId === identity.layerId;
}

/** Interpret only the matching immutable historical record. The result is not
 * a grant or a statement about current membership, Page or lifetime. No row,
 * incomplete evidence or corrupt results do not prove a rejected write. */
export function interpretPageFirstCreateReceipt(identity: Identity, candidate: unknown) {
  const row = storedReceipt.safeParse(candidate);
  if (!row.success) return { kind: "outcome_unknown" } as const;
  const r = row.data;
  if (r.id !== identity.receiptId || r.boardId !== identity.boardId || r.actorId !== identity.actorId ||
      r.requestId !== identity.requestId || r.operation !== operation || r.fingerprint !== identity.fingerprint)
    return { kind: "receipt_mismatch" } as const;
  const single = z.tuple([singleBirth]).safeParse(r.committedEntities);
  if (!single.success || !matchesBirth(identity, single.data[0])) return { kind: "outcome_unknown" } as const;
  const birth = single.data[0];
  return { kind: "historical_commit", receiptId: identity.receiptId, pageId: birth.id,
    bornLifetimeId: birth.lifetimeId } as const;
}
