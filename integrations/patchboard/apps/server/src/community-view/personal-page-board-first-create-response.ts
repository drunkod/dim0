import type { BoardPageFirstCreateResult } from "./personal-page-board-first-create.ts";

const privateHeaders = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
};
const json = (body: object, status: number): Response =>
  Response.json(body, { status, headers: privateHeaders });

/** Unmounted response mapping; it never invokes the service or authorizes a
 * request. A future, explicitly enabled Board-only route must call it inside
 * runNativeAccountRequest after authenticated Board admission and bounded input
 * decoding. The legacy note route is not a fallback. */
export function boardPageFirstCreateResponse(result: BoardPageFirstCreateResult): Response {
  switch (result.kind) {
    case "committed":
      return json({ pageId: result.pageId, lifetimeId: result.lifetimeId }, 201);
    case "invalid":
      return json({ error: "INVALID_PAGE_CONFIGURATION" }, 400);
    case "conflict":
      return json({ error: "PAGE_CREATE_CONFLICT" }, 409);
    case "unavailable":
      return json({ error: "PAGE_UNAVAILABLE" }, 404);
    case "outcome_unknown":
      // A 503 keeps native-account work unsettled. Read through the current
      // authorized Board context; absence alone is not rollback evidence.
      // There is no request-ID replay promise for this operation.
      return json({ error: "COMMIT_OUTCOME_UNKNOWN", read_before_retry: true }, 503);
  }
}
