# Wave 127 - atomic nested Sheet ancestry and promotion closeout

Scoped [#113](https://github.com/drunkod/dim0/issues/113), [#112](https://github.com/drunkod/dim0/issues/112), and [#246](https://github.com/drunkod/dim0/pull/246) release diagnosis, following [Wave126 qualification](../wave126/acceptance.md).

Pinned base: adb3a33f1d92ed38ca99bc27ef325486db341303. Tested source/fixture Git tree before adding observed evidence: 5bafcd2ea997bb71f81543a5518bf6a271f7098a.

## Exact Typewriter execution

Ten initial GPT-6-Luna-low workspace-write packets: two for release diagnosis and rerun decision, five for atomic Sheet guarding, three for promotion acceptance mapping, multi-PDF evidence review and the smallest gap reproduction. Eleven accepted executions including sequential corrective worker 11. All 22 unique authorized files independently matched architect-authored final bytes, manifest SHA-256, modes and pinned baseline. See [handoffs](handoffs/) and [verification](verification.json). No autonomous design, dependencies, tests or Git actions by executors. The integrator corrected the two-record schema refinement to guard length and ID validation before accessing elements and retained original unguarded stale-version-before-kind precedence; final qualification uses corrected bytes.

## #113: transaction-bound nested Sheet leaf patch

New optional sheet_ancestry wire parameter contains exactly two ordered captured ancestor IDs/versions (immediate parent then root). Canonical alias duplicates, self-reference, malformed versions and non-body patches are rejected. The request fingerprint includes the guard only when present and preserves legacy unguarded digest and deterministic receipt identity. REST, MCP and native assistant tools dispatch to the same patch service. Authorization and target ownership remain mandatory; exact already-committed receipt replay precedes new ancestry validation.

Inside the existing serializable Jazz transaction, guarded requests read and validate the leaf and both ancestors: exact original IDs/versions, same board, live Sheet placement, group-free hierarchy, expected immediate parent and root, no mixed folder parent, no children on the leaf. The guard checks before leaf CAS/revision/event/receipt writes. Guarded text is bounded standalone Markdown without page directives or asset references. SHEET_ANCESTRY_CHANGED is a distinct 409; no fabricated stale-leaf authorization. Serializable retries revalidate the same captured path and versions.

New nested offline drafts freeze sheetAncestryGuard=true and transmit the original path. Conflict Apply creates a new reviewed guarded request after exact review and saved-row CAS. Existing direct pages and already-frozen Wave126 nested requests keep their original wire bytes; no migration silently modifies a pending request's fingerprint. Those historical unguarded requests retain Wave126 client-side protections, not the new server-side guarantee. Client pre/postflight remains conservative if ancestry changed after a commit. Exact server replay remains available with valid access. No new storage tables or IndexedDB version.

Real SQLite test stages a concurrent ancestor edit after preflight but before the patch transaction, verifies rejection with zero leaf/receipt/event/revision writes, exercises new child admission denial, valid guarded commit, stale leaf and changed guard rejection, exact historical replay after a later ancestor edit and cold reopen, old fingerprint and viewer denial.

## #246: release diagnosis, not speculative repair

[Exact-head reproduction](246-policy-reproduction.md) and [release gate](246-release-gate.md) record retrieved hosted logs, byte-identical policy and lock inputs, local timing breakdown, 2/2 unchanged policy cases, 2/2 timed cases, 18/18 full local web suite on the exact candidate. Original guest timeout 5003 ms against 5000 ms, no failed policy assertion reported. Local startup and seed dominate. Exact hosted cause remains unconfirmed. GitHub rejected the targeted job rerun while the workflow was queued. No timeout or policy change and no claim of hosted recovery.

## #112: audit and next bounded gap

[Closeout matrix](112-closeout-matrix.md) maps original requirements to merged or pending evidence. [Multi-PDF evidence review](112-multi-pdf-evidence.md) verifies both distinct document IDs and parents, page-two citations, v1 document versions, two note edits and exact retries. Stale/missing second PDF rejection is server/storage evidence, not a second browser failure journey. Existing Wave126 evidence reused, no redundant provider or PDF run.

[Subpage admission gap](112-subpage-gap.md): actual BoardRegistry, BoardPersistence and IndexedDB snapshot cold reopen confirm a root Sheet plus one existing subpage retains both original IDs and converted parent relationship, but the same shared asset-free admission validator used by production refuses the shape before journal creation or dispatch. No local data loss. This is a persistence/admission reproduction, not a new installed UI attempt. The next scoped implementation is specified; no production promotion widening in this wave.

## Qualification

- Frontend: 820 passed, one pre-existing skip, 24 files. Separate subpage gap reproduction: 1/1. Transport: 11/11. Server: 51/51. Final application/server TypeScript and changed-file ESLint pass.
- One focused installed Helium run, exit 0:
  node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --helium --wave127-atomic-sheet
- [Atomic Sheet evidence](evidence/wave127-atomic-sheet-result.json): real offline nested leaf edit with frozen guard, cold offline restart, first canonical commit with intentionally lost response, second cold restart, byte-identical retry, exact receipt through REST and MCP. Two canonical REST requests, one committed write v1 to v2, both ancestors unchanged, zero offline/extra mutations, independent Viewer and actual nested page reload.
- [Strict authority audit](evidence/wave127-authority-result.json): no unexpected legacy calls, no adoption or provider POST.
- [Machine-readable results](acceptance-results.json).

## Delivery and limits

New draft is stacked on PR #251. PR #245 remains first in release queue until exact-head hosted qualification and CLEAN state. #246 retains its failed hosted job until a permitted successful rerun or evidence-based correction. All dependency merges and hosted gates remain mandatory. No issue is closed by this report. Historical unguarded nested requests cannot gain atomic ancestry checking without changing their original request contract. Live OCR/Tavily/Daytona acceptance remains outstanding.
