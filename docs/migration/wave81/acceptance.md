# Wave 81 local qualification — M1 first slice, not publication-ready

Contract: [contract.md](contract.md); [authorization trace](authorization-trace.md); [#60](https://github.com/drunkod/dim0/issues/60), [#81](https://github.com/drunkod/dim0/issues/81), [#49](https://github.com/drunkod/dim0/issues/49). Baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4. Qualified source 1084f6c21eaa59255472e22606d07d3efb396221, tree 725e47bcff59712859ca854e5e3b671e474cf904. All implementation/test work local; no publication, merge, issue closure, new grant, real customer/billing data or deletion, security/permission/configuration setting changes.

## Execution

Ten parallel Codex CLI gpt-6-luna/low exact-copy packets. Ten exits zero; all 23 distinct architect-authored outputs independently byte/hash verified. No corrective packet required. [Executor evidence](evidence/verified-workers.json), [handoffs](handoffs/). Earlier Wave80 localization refusal remains separately blocked; neither the refused operation nor an alternate write was attempted. RU dictionary and prior RU assertions unchanged. The diff also leaves account-adapters, private-auth, Jazz schema/permissions, lockfiles, engine and existing turn-origin/command journal code unchanged.

## Backend M1 first slice

- Existing MCP board scope, exact board admission and durable protected SQL write lease remain authoritative. Create/update observation begins only after the current role and remaining domain preconditions inside the actual serializable Jazz transaction, immediately before entity insert/update. An internal prepared callback is not serialized input. A retried transaction owns one handle. Domain success after result.wait is committed; throw after prepared is unknown, not proof of no write. Before-prepared denials produce no event. Generic create/update do not promise replay/idempotency. Telemetry failures never change domain result or lease settlement.
- Single-process opt-in local runtime, bounded tracker (256 boards, 32 handles/board, monotonic 10s stale threshold, process-random epoch, safe increasing sequence, exact handle completion). Unknown after stale, overflow, or restart. Only create_canvas_entity and update_canvas_entity instrumented, not other tools or manual edits. No grant/activity conflation.
- GET /patchboard-private/api/agent-activity?board_id=<uuid> is no-store, exact session/account/subject/current direct membership authorized. Reject wrong scope, foreign board, invalid/extra query and method. Flag off 404. Snapshot only safe board/epoch/seq/status/count/tool/result fields. No public or bearer route. PATCHBOARD_MCP_OBSERVE=1 restricted to loopback; default off; no production flag activation.
- [Actual registered callback overlap](evidence/mcp-callback-overlap.json): SDK linked InMemoryTransport, same callback factories, actual disposable Jazz mutation with existing protected SQL admission/lease functions. Reuse existing synthetic grant row; no new grant or external OAuth. Hold real committed result wait before acknowledgement. Active counts and independent SQL lease counts both 1,2,1,0; canonical entity IDs, versions 1/2, actor and exact returns verified. [Negative cases](evidence/mcp-activity-negative.json): idle/list/manual/denied/foreign/viewer/conflict/invalid no activity; telemetry faults preserve result; uncertain throw unknown. [Actual session route proof](evidence/authorized-activity-route.json): default off, denied cases, viewer reads, strict no-store, restart unknown and exact allowlist.

## Frontend and Helium

- VITE_SASHAI_MCP_OBSERVE=1 and VITE_SASHAI_MCP_ACTIVITY=1 independently opt-in; disabled configuration preserves prior behavior. Poll only while visible observation has ready scoped board/role; 1500ms, 3000ms timeout, 3/6/12s error backoff. Exact session validation, bounded epoch/sequence handling, abort and discard on hide/exit/scope change. Clear stale state to unknown, not fabricated active. Existing selector/button/composer remains stable; no changes to native submit guard, draft/history or permissions. English fallback only for new status copy, RU not qualified.
- Installed Helium, one shared build, English 1440x900 and 430x756. Actual initial local route returned unknown with no-store; later statuses controlled via browser fixture, model responses controlled (no live provider). Active 2 -> 1 -> recent -> unknown/stale -> fresh after epoch change, keyboard focus/draft/history preserved; zero model calls during observation, exactly one after explicit return per viewport, zero polling after return and navigation. Three controlled model calls total including seed. 20 status requests. Compact and drawer measured inside viewport and no overlap; low-zoom Board contents actual pointer opened both widths. Six screenshots retained at /private/tmp/sashai-wave81.DIHSuw/browser-initial; [hash manifest](evidence/screenshots.json), [browser result](evidence/wave81-activity-ui-result.json), [desktop geometry](evidence/wave81-en-1440-case-result.json), [mobile geometry](evidence/wave81-en-430-case-result.json). Mobile disclaimer bottom 660px, Board contents top 684px (24px separation). One read-only stylesheet retry, no second browser build. Not actual external OAuth-client-to-browser acceptance.

## Qualification

| Check | Result |
| --- | --- |
| Focused server | 8/8 |
| Server and frontend TypeScript | Pass |
| Targeted frontend ESLint | Pass |
| New frontend tests | 4/4 |
| Focused frontend | 115/116; same RU assertion fails |
| Required integration | 342/342 (schema 2/2; server 334/334; MCP 6/6); one isolated run after Helium |
| Installed Helium EN | 2/2 viewports, six screenshots |

[Exact qualification and log SHA-256 record](evidence/qualification-summary.json). Full integration and browser did not run concurrently. All runtime/test outputs remain byte-identical to executor manifests.

## Outstanding gates and delivery

#60 M1 first slice local, only two tools; independent installed external OAuth client proof pending separately authorized path, multi-worker unsupported, RU desktop/mobile not qualified. #81 draft/history/focus and #49 adjacent chrome geometry verified only; full original UI and shape/caption design criteria not closed. RU refusal remains separate, test failure is retained, no bypass. Hosted read-only review: 23 open issues, #216 76/76, #217 71/71, #218 70/71. Wave80 reconciled migration proof 3/3 at tree 3e9c6ba6bc93fc26e71ffd7ce040f7879c14a271, correction b5910696 local only, no migration rerun in Wave81. Publication requires separate explicit approval. No issue closed.
