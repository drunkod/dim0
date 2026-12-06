# Wave131 - same-ID bounded Sheet tree promotion

Scoped [#112](https://github.com/drunkod/dim0/issues/112), following [Wave130](../wave130/acceptance.md). Pinned base: adfbe91827337a9724be7754ce306ffcb98983ff. Verified source/fixture Git tree before adding observed evidence: f9c0668939b65e454d88643e3363d41bbbb6b46f.

## Exact execution

Ten initial GPT-6-Luna-low workspace-write packets: seven implementation/qualification assignments, two release audit assignments and one read-only disk triage evidence assignment. All twenty distinct authorized files independently verified against architect-authored final bytes, SHA-256, modes, exact inventory, model/effort, isolated output roots and pinned baseline. See [handoffs](handoffs/) and [verification](verification.json). No worker design, builds, dependencies, tests, Git actions or merge authority.

## Contract

CodeGraph traced sheetSubpageAdoptionTailIds through client capture and protected tail validation, canonical initial HTTP admission, server reconcileBoardAdoptionTail and verifyAdoptedDocumentCapture. The existing header action restores exact original active note route. One functional production change in the shared validator; server comment updated to reflect the expanded bound.

Admit exactly two to four connected live asset-free group-free Sheet records in one board. One root, unique normalized IDs, exact original raw parent IDs for every descendant, no folder parent on descendants, DFS visits every record exactly once, rejecting disconnected components, cycles, aliases and dangling parents. Deterministic sorted traversal for validation only; original request order, IDs, fingerprints and journal bytes are unchanged. Existing pair, straight-chain and sibling contracts retained. Ancestors including original page references are immutable at version 1. Exactly one leaf may change standalone bounded Markdown or clear. The union of acknowledged version-advanced and newly changed leaves must contain at most one participant, even after restoring its old body. No topology change, addition/removal during frozen promotion, metadata/asset changes or arbitrary larger trees.

Existing serializable server transaction validates exact receipt-bound baseline and all live rows before writes, with explicit changed-leaf write fence. Exact historical replay remains available after unrelated later writes; final owner-only verification rejects stale or incomplete canonical state. Verifier checks full count, tree and latest receipt digest, client separately compares all canonical records before registry CAS. No new fields, tables, routes, or distributed atomicity claim.

## Qualification

- Frontend 107/107 across 19 files. Shared validator covers all four rooted four-node shapes (chain, shallow fork, mixed depth and nested fork), input permutations, leaf changes, participant lock, invalid topology/IDs/parent links. Actual IndexedDB capture and cold replay of initial and tail, all four individual canonical record mismatches after successful read verifier block local registry cutover. Prior frozen smaller command tests retained, new two-/three-record frozen commands cannot expand to four. Earlier over-limit fresh-capture rejection fixtures intentionally now use five records, while all frozen expansion/topology rejection assertions remain intact.
- Server 84/84. Real SQLite four-record promotion and replay; immutable root, branch, untouched sibling at v1; edited leaf v2; restore original body v3 and still reject participant switch. Wrong receipt count/hash, Viewer denial, exact SQLite reopen, sequence-only receipt, eleven stale/corrupt cases covering ancestors, untouched sibling, edited leaf, changed links, deleted records, same-version payload changes and extra participant. Zero partial writes or success batch receipts. App/server TypeScript and focused lint passed.
- Installed Helium: one shared build, actual local root editor creates two direct subpages and one nested page under one of them. Actual header Enable Sync from nested leaf; held then lost initial ACK; real second local tab saves only leaf; cold restart and exact replay; lost tail ACK; second cold restart, exact frozen retry; receipt-bound verifier; root v1, branch v1, untouched sibling v1, edited leaf v2. Original active nested leaf returned by real header action. Independent Viewer denied before explicit share, then exact MCP list/get of all four records, real rendered page-card navigation and read-only state including reloads. Three initial, two reconcile, one verify-capture requests; zero unexpected legacy or unrelated canonical writes. [Browser evidence](evidence/wave131-sheet-tree-adoption-result.json), [authority evidence](evidence/wave131-authority-result.json), [machine-readable results](acceptance-results.json).

## Release and disk triage

[Exact release queue](release-queue.md) confirms all stacked heads and bases. Main remains 4331c9e9; #246 has 71/72 successful checks, same unchanged head and attempt 2 still queued at the recorded snapshot. [Qualification record](246-qualification.md). No fresh recurring timeout, so no policy assertion, deadline, dependency or CI change and no duplicate rerun. #247 through #255 and this candidate remain gated on dependency order and fresh exact-head 72/72 and CLEAN checks.

[Disk triage](disk-triage.md) records 24 registered worktrees, 13 clean/main-reachable/inactive/unlocked candidates for manual review, approximately 14.04 GiB reported generated directory usage in those candidates (not guaranteed physical savings). Active frontend installation preserved. No files or worktrees removed.

No issue closed. Live provider acceptance, larger trees, mixed assets and other original #112 workflows remain outstanding.
