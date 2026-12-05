# Wave 85 acceptance

Baseline: 3bc257251acd6d927c939cc3df51ceda84e90830. Final source before docs: 7c4dfbaf1b26e1e40d2587f3a0aca87e3393000b / ad13a7e2454a08d97b385ba4da624224f45c10f3.
Focused revision: 7c4dfbaf1b26e1e40d2587f3a0aca87e3393000b / ad13a7e2454a08d97b385ba4da624224f45c10f3. Required suite revision: 7c4dfbaf1b26e1e40d2587f3a0aca87e3393000b / ad13a7e2454a08d97b385ba4da624224f45c10f3. First browser revision: 7c4dfbaf1b26e1e40d2587f3a0aca87e3393000b / ad13a7e2454a08d97b385ba4da624224f45c10f3.
Later browser-only corrections, if any, do not change runtime or required test bytes. See qualification-summary.json for exact outcomes and evidence.

## Implementation and tests

- #112 shared fixed-parent nested forest validator: actual three-record baseline refusal, now passes; folder parent must resolve to folder, cycle and missing parent refused, original depth 2 / per-layer 10 policy, 500 total rows and 2 MiB. Immutable original IDs, parents, metadata, folder versions. Preserve old one-folder and two-root parent-only move. Actual Jazz outer/inner plus empty nested sibling: edited notes advance once, others unchanged, original IDs/parents, exact receipt after reopening. Stale child and stale inner folder refused all partial writes and new receipts. IDB capture across layers/reopen verified.
- #113 explicit conflict review of a single eligible ordinary text conflict (title/body/pair). Fresh verified online account/subject and writable non-public board, current Jazz version compared with proposed draft, re-read before decision. Cancel no journal action; Keep current atomically removes only exact conflict; Apply atomically replaces with exact field values, fresh request ID, reviewed canonical version and subject-bound provenance. Normal receipt-backed replay, fresh role/identity check for reviewed replacement, exact receipt fields, no automatic rebase, renewed 409 retains both values for review. Old pending formats and existing live fence retained; new reviewed body-only also strict. Geometry, chains, deleted/unsupported records, non-writable or public-read boards not resolved; preserve draft. Historical offline copy unchanged.
- Added only new review labels to Russian dictionary, all existing keys unchanged. Known unrelated observation-selector failure not touched.
- Focused frontend 223 passed, one pre-existing skip; 23 new conflict tests; server-focused 35 passed; frontend/server TypeScript and targeted lint green.
- Required integration: 352 passed of 352, exit 0, complete green=True (schema/server/MCP [2, 344, 6]). No required tests removed.
- Browser journey results: {"nested hierarchy adoption": true, "explicit offline conflict resolution": true}. Same-owner disposable fixture only, no independent OAuth or separate member claim. Required suite launched separately after browser exit.

## Executor and scope

10 verified packets (10 original and 0 corrective); 20 verified output instances, 20 distinct final paths. All bytes match latest manifests. The integrator did all tests. Specs and issue references in contract.md and handoffs/. Browser scratch /tmp/sashai-wave85.bXCsvM.

23 open issues. Hosted drafts #216 76/76 CLEAN; #217 71/71 CLEAN; #218 70/71 UNSTABLE. No push, merge, issue close, changes to security/permissions, new grants, real billing or customer/deletion activity. #112/#113 are narrow acceptance slices; broader independent MCP and member/role browser acceptance remains unqualified. Native desktop, independent OAuth, provider and observation-selector blockers separate.
