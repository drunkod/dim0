# Wave128 - same-ID local Sheet and direct subpage promotion

Scoped [#112](https://github.com/drunkod/dim0/issues/112), following [Wave127's exact gap reproduction](../wave127/112-subpage-gap.md). Release [#245](https://github.com/drunkod/dim0/pull/245) merged at 72/72; [#246 handoff](246-release-handoff.md) retains the unresolved hosted job.

Pinned base: 0a2a02b0ae9d70e86eac52e91b23846dfabf4d26. Verified source/fixture tree before adding observed evidence: 2c7308df8179641ce6a13e6c98da3c9fe648e767.

## Exact execution and corrections

Nine initial GPT-6-Luna-low workspace-write packets (eight Sheet implementation/test assignments and one release handoff). Conditional slot 10 was not dispatched: no eligible rerun or second hosted timeout. Four corrective packets, 13 accepted executions, 14 unique byte-verified authorized files (13 changed against base; the sidebar was restored exactly). See [handoffs](handoffs/) and [verification](verification.json). The integrator designed, tested, and integrated every packet; executors only copied the exact prepared bytes.

The initial TypeScript run found a test annotation inference error; corrected and reran all four subpage tests. Initial installed Helium reproduced an inaccessible sidebar toggle behind the Sheet backdrop. Moved the explicit Enable/Resume action to the local Sheet header, retained dashboard navigation to release the existing writer fence, and restored the sidebar to the pinned base. The following build failed before browser interaction due to the integrator's path-predicate escaping error; the integrator's pnpm exec also triggered a dependency check and generated an untracked lockfile. Corrected the path predicates, archived the extraneous lockfile outside the checkout, restored dependencies with npm ci against the tracked package-lock.json, and ran direct binaries. No tracked dependency or build-script approval change. Final build, TypeScript, lint (one pre-existing hook warning), and installed Helium all passed. All attempts and corrections remain recorded; the passing final journey uses one shared build.

## Contract

Asset-free capture admits exactly one root Sheet and one existing direct leaf Sheet, two original distinct IDs, exact original board and sheetParentId, no folder parent on the leaf, no group, links, third record, or extra asset. Existing broad folder/ordinary/direct initial-service contracts unchanged. Only the leaf body may change while the initial acknowledgement is held; root and all other leaf metadata remain exact, including the original parent relationship. A clear body is represented by absent content. The same shared validator checks the initial capture, frozen baseline, and desired tail. Client admission runs before any journal or dispatch; canonical initial HTTP admission rejects unsupported shapes.

Existing receipt and sequence/hash contracts are preserved. Server validates exact canonical baseline and ownership inside the existing serializable transaction; stale root, stale leaf, changed parent and attempted second participant reject without partial writes or success receipts. Exact historical replay precedes new mutation checks as before. Final receipt-bound owner-only verify-capture uses the exact original initial request and, for an acknowledged tail, its sequence and snapshot hash. Requires both canonical records with the same IDs and relationship before the existing registry CAS. No schema or legacy-storage changes. Scope is not general arbitrary nested-board promotion.

## Qualification

- Frontend: 66/66, 13 files; corrected subpage test 4/4. Server: 56/56 (including existing PDF, transcript, nested folder and sibling move paths). Four real stale-subpage denial cases and receipt replay. Final app/server TypeScript 0, changed-file ESLint 0 errors.
- Installed Helium: actual root and subpage created using the local UI; from the existing leaf, explicit Enable Sync, initial acknowledgement lost, another same-profile tab edits only the existing leaf, cold restart, byte-identical initial replay, tail acknowledgement lost, second cold restart, exact initial/tail retries and receipt-bound canonical verification. Root v1, leaf v2, one canonical board; same active leaf opens on synced route; independent Viewer denied before explicit join, then reads both exact records through MCP and navigates to/reloads the read-only leaf.
- [Browser evidence](evidence/wave128-sheet-subpage-adoption-result.json), [authority evidence](evidence/wave128-authority-result.json): three initial requests, two reconciliation requests, one verify-capture; no unexpected legacy calls or unrelated canonical write. [Machine-readable results](acceptance-results.json).

## Delivery

New draft stacked on #252. Main is 4331c9e93ddad89e992deef86b1de26ae8578896, verified identical to the exact qualified #245 head. #246 was retargeted to main; its original guest policy timeout remains outstanding, no speculative deadline adjustment, no policy assertion weakened. All remaining dependency merges and hosted gates mandatory. No issue is closed. Live OCR/Tavily/Daytona acceptance remains outstanding.
