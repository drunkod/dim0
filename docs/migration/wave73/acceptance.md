# Wave 73 local qualification

Qualified source: `c89e733de186580a701da482183fc2d7c78e7c7a`. Tested tree: `7ba902621d965d447e513ec60911a04834b41b7b`. This documentation follow-up contains no runtime code changes.

## #131 — nested empty-folder revision

[Issue #131](https://github.com/drunkod/dim0/issues/131), [Wave 61 root-folder precedent](https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md). The prior source retains eligible empty root folders but deletes a fresh nested folder without a restorable revision. Four new disposable tests failed on the baseline at the missing parent anchor. Extend the explicit single-entity deletion only to eligible empty nested folders under an eligible canonical root parent. Preserve the existing root-folder snapshot tag. The new private tagged snapshot stores the exact parent ID/version/writer/digest; anchor the parent incarnation in the existing revision head without modifying its public record. The same transaction checks references, sidecars, tombstone version/digest/writer and parent anchor. Existing placement/capacity, current access, CAS, receipt and replay remain unchanged. Reject changed or recreated parents conservatively. No schema, permission, or new API changes.

Three parallel gpt-6-luna low exact-copy Codex executors produced five files, all independently SHA-256 verified before integration and again against the committed source. See [handoffs](handoffs/) and [verified worker hashes](evidence/verified-workers.json). CodeGraph was not initialized in the current worktree and the older available index did not contain the restore symbol; the exact candidate source and prior issue/acceptance documentation were inspected directly.

## Verification

- Baseline nested-folder regression 0/4, four expected failures at the missing parent anchor.
- Real disposable Jazz revision suites 28/28, including nested restart, edited parent, recreated parent and full child layer; independent Viewer readback and replay preserved.
- Folder navigation, hierarchy, reparent and grouping 6/6.
- Frontend native board-tools tests 13/13.
- Full frontend TypeScript (Node 22.23.2), server TypeScript, targeted frontend lint and production Jazz-profile Vite build passed. Vite emitted chunk-size and outdated browser-data warnings; no dependency upgrades or install-script approvals were made.
- [Local dependency correction](local-dependencies.md) explains the mixed reused installation and clean lockfile-based replacement. No tracked dependency manifests changed.
- [Machine-readable exact-source qualification](evidence/qualification-summary.json).

## Limits and delivery

This is bounded local service qualification. The complete integration suite was last run at Wave 72 (302/302); it was not rerun on this changed tree. No fresh Helium or independently authorized external MCP restoration journey, mini-app runtime rebuild, native installer, or hosted checks were performed in Wave 73. Nonempty/grouped/asset-bearing folder restoration, historical revision import and broader linked structures remain outside this slice. #131 remains open. Wave 72's prior stopped three-client dispatch was not rerouted; live #129 providers, #130 external quota/Stripe tests, and trusted #134 stream termination evidence remain outstanding. Production deletion remains disabled.

Remote read-only check: #216 76/76, #217 71/71, #218 70/71 (one migration fixture failure), all draft. All 23 issues remain open; the original local branches at a472015f, b4713143 and b5910696 are intact. No push, merge, issue closure, real account/billing access, or permission change. Delivery still requires separate approval for #216 -> #217 -> #218 and the isolated migration correction.
