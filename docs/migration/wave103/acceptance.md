# Wave103: folder-bound offline body + move (#113)

Stacked on #228 (9b917c99). Existing durable outbox and Jazz patch/format services; no new schema, storage model, endpoint, or dependency changes.

- Exactly one body edit and one move on the same eligible downloaded folder child, in either order. Original parent, board, account, subject, expected versions, and exact predecessor are checked. The existing geometryParentId marker binds the body row; boundBody identifies a strict text row. Mixed geometry move/resize and old standalone/root formats stay distinct. Duplicate, third, and body/resize combinations remain unsupported.
- Receipt-first replay after ambiguous acknowledgement uses the original request and receipt/event identity, never an updated request with a reused identity. A committed body is not rewritten when a later move conflicts.
- Review validates canonical parent and exact conflict suffix. Apply creates a fresh request only for uncommitted operations; Cancel preserves drafts; Keep current clears only reviewed rows. Deliberately conservative: if another editor reparents the child, Apply is disallowed for the whole parent-bound sequence, even if only its body suffix remains. No old folder-relative coordinates applied in a new folder.
- Existing reader controls distinguish body and position drafts; same-parent title conflict retains competing title.

## Central verification
Six Luna-low mechanical executors, ten distinct files byte-identical to architect-authored manifests. One ambiguous source anchor corrected in packet preparation before dispatch, no worker failure or unauthorized output. See [handoffs](handoffs/) and [verification](verification.json).
Focused frontend: 462 tests passed in 21 files, one pre-existing skip; 22 new cases in folder geometry suite. TypeScript, ESLint, and browser helper syntax passed. Both memory and IndexedDB test engines, both orders, receipt identity, restart, exact conflict review, reparent, and regression cases. Existing installed dependencies used; schema resolves to this candidate. No fresh full hosted matrix run claimed.

## Installed Helium
One actual body-first journey: two durable drafts survive navigation and cold restart. Body commit v2 loses acknowledgement, independent editor writes title v3. Restart recovers original v2 receipt exactly; original move gets 409. Restart preserves only the move conflict. Cancel keeps it. Apply commits only reviewed move v4 with fresh request ID; another lost acknowledgement and restart replay exactly the same format receipt. Five owner mutation attempts, four profile restarts, final empty journal. Original folder/body, competing title, position (140,160), siblings/folders verified by independent OAuth read-only Viewer MCP list/get, REST and reload. Reverse order covered by focused tests, not a second browser journey.
The separate actual Model settings readiness probe found no configured OpenAI/OpenRouter model/key and no managed options. No live inference, no credential transfer. #57/#59 remain blocked on authorized live-provider acceptance; see roadmap PR #58.
Full machine-readable [acceptance results](acceptance-results.json). Raw logs and screenshots retained under the recorded MacBook evidence root. New browser flags are opt-in local journeys; hosted qualification remains required. Do not close #113 from this bounded slice alone.
