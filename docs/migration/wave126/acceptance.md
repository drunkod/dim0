# Wave 126 - folder two-PDF promotion and offline nested Sheet leaf

Scoped implementation of [#112](https://github.com/drunkod/dim0/issues/112) and [#113](https://github.com/drunkod/dim0/issues/113), following [Wave125 qualification](../wave125/acceptance.md).

Pinned base: 0c169ec729849c4eb450a334feef47a5c92f8255. Tested source/fixture Git tree before adding observed evidence: d124d5b5ca5fa423b240c03b047c90a67d6360d5.

## Exact Typewriter execution

Ten initial GPT-6-Luna-low workspace-write workers, five per issue, plus one sequential test-only corrective worker. All eleven exited 0; 22 unique authorized files independently matched architect-authored final bytes, manifest SHA-256, modes and pinned baseline. See [handoffs](handoffs/) and [verification](verification.json). No autonomous design, dependencies, tests or Git actions by executors. The initial packet script contained a Python quoting error, caught before dispatch and corrected centrally. Initial lint and application typecheck flagged eight unused imports/setup symbols in the new nested Sheet test. Corrective worker 11 removed only those unused symbols, retaining every assertion; 11 affected cases, final application typecheck and lint rerun passed.

## #112: two completed PDFs in the same existing folder hierarchy

Extend the shared folder capture validator from one to one or two PDFs. Require an exact bijection between distinct original document IDs/titles and completed rectangle document entities, with existing validated parent hierarchy. Retain all existing entity, snapshot-byte, page, chunk, grouping, image and document quota limits. No change to initial or tail commands, receipts, versioning, fingerprints, registry CAS or historical single-PDF replay. The existing serializable canonical verification now explicitly matches the full sidecar inventory by unique canonical storage ID and exact board/version/page count/chunks. Full folder entity digest continues to include document title, parent and version. Two previously admitted note text participants remain supported.

Actual IndexedDB regressions cover one and two PDF captures (initial and tail), reverse insertion order, exact frozen replay after cold reopen, late last-document text change blocks registry flip and preserves local records. Real SQLite tests verify invalid/missing/duplicate/mismatched PDF entities/sidecars, rejected stale second document chunks/page count/version/title with no partial writes or new success receipt, both version-1 sidecars immutable on valid note tail, exact historical replay after server reopen and missing second sidecar blocks verification and subsequent reconciliation. Independent Viewer retrieves both original page-specific chunks.

## #113: existing root Sheet -> intermediate Sheet -> leaf

Extend the existing downloaded-sheet helper to unique board-scoped ancestry of length one or two. Reject foreign, missing, duplicate, malformed, cyclic, mixed folder or deeper paths; no ordinary canvas geometry or non-leaf body editing. Add Parent Sheet navigation on the existing offline route. The bounded new slice permits one standalone Markdown body draft on the leaf. The optional sheetAncestry marker is present only for a nested draft: immediate parent then root, both original IDs and versions. Existing direct page records have no marker and must still resolve to a direct root child. Capture displayed and saved path against the exact replica in the existing journal transaction. No new IndexedDB store/version, new server write or wire parameter.

The canonical replay path checks role/identity and full captured ancestry before dispatch; for new nested drafts it also re-reads ancestry after the matching receipt, before acknowledging locally. A mismatch retains the exact request (unknown outcome) rather than silently deleting it. Conflict review and explicit Apply revalidate the captured versions and complete path, retain original parent and ancestry in a new reviewed request, and compare them atomically with the saved conflict. Even a metadata/body change to an ancestor advances its version and conservatively blocks Apply. This is a client-side pre/postflight ancestry fence, not a new server-side multi-row ancestor CAS; a race between check and commit is not claimed to be atomic. Keep current retains the existing exact explicit discard semantics.

Both storage engines and a real IndexedDB cold reopen cover full ancestry, malformed/ambiguous path, original direct-page compatibility, leaf-only admission, stale replica, changed ancestor, stale review, access downgrade, exact lost-response retry and post-receipt ancestry change. Existing Wave124/125 tests remain intact.

## Qualification

- Frontend: 910 passed, 1 pre-existing skip, 36 files. 6 new multi-PDF journal and 11 nested Sheet cases; latter rerun after test-only cleanup (not additive).
- Server: 64 passed, 0 failed. Final application and server TypeScript checks and changed-file ESLint pass.
- One shared installed Helium build and run, exit 0:
  node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --helium --wave126-multi-pdf-nested-sheet
- [Nested Sheet](evidence/wave126-offline-sheet-page-result.json): real offline root/subpage/leaf navigation including Parent Sheet, exact captured two-ancestor draft, cold offline profile restart, exactly one canonical patch and matching receipt v1 to v2, both ancestors unchanged, zero offline/extra mutations, independent read-only MCP Viewer and actual nested page reload.
- [First raster](evidence/wave126-local-raster-result.json), [second raster](evidence/wave126-second-raster-result.json), [local capture](evidence/wave126-local-capture-result.json), [held edits](evidence/wave126-held-edit-result.json), [two-PDF promotion](evidence/wave126-folder-pdf-text-result.json): two actual distinct image-only PDFs imported in separate layers using controlled OCR, first actual local assistant page citation, both exact local sidecars, two actual note edits while acknowledgement held, exact frozen initial and tail replay after two cold profile restarts, two original note IDs v2, both PDFs v1, unchanged hierarchy and private transcript; independent MCP Viewer obtains both page-two citations and both page-one decoys, verifies original PDF IDs and parents and reloads both real layers. Private thread access denied.
- [Strict authority audit](evidence/wave126-authority-result.json): zero unexpected legacy calls, two canonical local parser POSTs, one canvas patch, three initial adoption requests, two tail requests, one final verification; no assistant-web/code POST.
- [Machine-readable results](acceptance-results.json).

## Delivery and limits

New implementation is stacked on PR #250. PR #245 remains first in release queue and is retargeted to main at b0cbfd58187ba73de30152ec6bc97e02d75f5545. Hosted CI and all dependency merges remain mandatory. OCR/model results are controlled disposable fixtures, not live inference; no credentials required. Live OCR/Tavily qualification and broader issue scope remain outstanding. No issue closure is implied.
