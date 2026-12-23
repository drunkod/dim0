import { WriteWaitTimeoutError, type Db } from "jazz-tools";
import { z } from "zod";
import {
  CanvasConflict, CanvasHierarchyConflict, CanvasInvalid, CanvasPermissionDenied, canvasEntityIdPattern,
} from "../canvas-entity-service.ts";
import { PageCanonicalUnavailable } from "./canonical-page.ts";
import { PageLifetimeUnavailable } from "./personal-page-binding.ts";
import { createPersonalPageLifetimeBirth } from "./personal-page-lifetime-birth.ts";

const firstCreateInput = z.object({
  board_id: z.string().uuid(),
  layer_id: z.string().regex(canvasEntityIdPattern).nullable(),
  markdown: z.string().max(16_000),
}).strict();

export type BoardPageFirstCreateResult =
  | { kind: "committed"; pageId: string; lifetimeId: string }
  | { kind: "unavailable" | "invalid" | "conflict" }
  | { kind: "outcome_unknown"; readBeforeRetry: true };

type BoardFirstCreateContext = Readonly<{
  /** Derived from the authenticated Board actor inside runNativeAccountRequest; not request data. */
  accountId: string;
  request: Request;
}>;

/** Source-only Board service adapter, not an HTTP handler. A future adapter
 * selects the exact route, reads bounded JSON, and calls this only inside the
 * existing authenticated Board operation. It must not fall back to write-note
 * after any attempted birth, including an unknown commit outcome. */
export function createBoardPageFirstCreate(
  db: Db, options?: Readonly<{ enabled: boolean; publicOrigin: string }>,
): ((context: BoardFirstCreateContext, body: unknown) => Promise<BoardPageFirstCreateResult>) | undefined {
  if (options?.enabled !== true) return undefined;
  const birth = createPersonalPageLifetimeBirth(db, { enabled: true });
  if (!birth) return undefined;
  const { publicOrigin } = options;
  return async ({ accountId, request }, body) => {
    if (!z.string().uuid().safeParse(accountId).success || request.method !== "POST" ||
        new URL(request.url).origin !== publicOrigin || request.headers.get("origin") !== publicOrigin ||
        request.headers.get("x-expected-account-id") !== accountId) return { kind: "unavailable" };
    const input = firstCreateInput.safeParse(body);
    if (!input.success) return { kind: "invalid" };
    const { board_id, layer_id, markdown } = input.data;
    try {
      const committed = await birth({ accountId, boardId: board_id, layerId: layer_id }, markdown);
      return { kind: "committed", ...committed };
    } catch (error) {
      if (error instanceof WriteWaitTimeoutError) return { kind: "outcome_unknown", readBeforeRetry: true };
      if (error instanceof PageLifetimeUnavailable || error instanceof CanvasConflict ||
          error instanceof CanvasHierarchyConflict) return { kind: "conflict" };
      if (error instanceof CanvasPermissionDenied || error instanceof PageCanonicalUnavailable)
        return { kind: "unavailable" };
      if (error instanceof CanvasInvalid || error instanceof z.ZodError) return { kind: "invalid" };
      // Keep other infrastructure failures opaque. The Board dispatcher must
      // not report a rollback or settle its work lease from this exception.
      throw error;
    }
  };
}
