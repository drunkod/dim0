import { createHash, randomUUID } from "node:crypto";
import type { Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { createCanvasEntityInTransaction, jazzCanvasStorageId } from "../canvas-entity-service.ts";
import { buildTypedCanvasPayload, writeNoteInput } from "../canvas-note-create.ts";
import { resolveCanonicalPageInTransaction } from "./canonical-page.ts";
import { PageLifetimeUnavailable } from "./personal-page-binding.ts";

type AuthenticatedBoardWriter = Readonly<{
  accountId: string;
  boardId: string;
  layerId: string | null;
}>;

/** Dormant first-birth command for an already authenticated Board writer.
 * Its caller supplies actor/scope as server context, never a request body.
 * The existing Board write and canonical Page checks still run inside the
 * exact same transaction. No generic note, read/bootstrap or grant creates
 * a lifetime. Legacy adoption and recreation require a separate policy. */
export function createPersonalPageLifetimeBirth(db: Db, options?: Readonly<{ enabled: boolean }>) {
  if (options?.enabled !== true) return undefined;
  return async ({ accountId, boardId, layerId }: AuthenticatedBoardWriter, markdown: string) => {
    // Match the native Board setup UI's deterministic ID; the server computes
    // it and the caller cannot supply a different saved Page or lifetime.
    const pageId = createHash("sha256").update(JSON.stringify(["DIM0 Community Page v1", boardId, layerId]))
      .digest("hex").slice(0, 32);
    const input = writeNoteInput.parse({
      id: pageId, title: "DIM0 Community Page", note_type: "text", x: 0, y: 0, parent_id: layerId, markdown,
    });
    const commit = await db.serializableTransaction(async tx => {
      const page = await createCanvasEntityInTransaction(tx, {
        boardId, actorId: accountId, kind: "node", payload: buildTypedCanvasPayload(boardId, input),
      });
      if (page.version !== 1) throw new PageLifetimeUnavailable();
      await resolveCanonicalPageInTransaction(tx, { accountId, boardId, layerId, pageId });
      const configEntityId = jazzCanvasStorageId(page.id);
      if ((await tx.all(app.pageConfigLifetimes.where({boardId,configEntityId}))).length !== 0)
        throw new PageLifetimeUnavailable();
      const lifetimeId = randomUUID();
      tx.insert(app.pageConfigLifetimes, {boardId,configEntityId,lifetimeId,active:true}, {id:lifetimeId});
      return Object.freeze({pageId,lifetimeId});
    });
    await commit.wait({timeoutMs:10_000});
    return commit.value;
  };
}
