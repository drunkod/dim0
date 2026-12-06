# Wave 125 - explicit Sheet conflict recovery and two-note PDF promotion

Scoped implementation of [#113](https://github.com/drunkod/dim0/issues/113) and [#112](https://github.com/drunkod/dim0/issues/112), following [Wave124 qualification](../wave124/acceptance.md).

Pinned base: 2cadcf3b3bd0fd9cd1fde9cbef826b745ab638f0. Tested source/fixture Git tree before adding observed evidence: 73229d505bffc977eadc1679f4183433bae6302e.

## Exact Typewriter execution

Ten initial GPT-6-Luna-low workspace-write workers, five per issue, plus one corrective worker. All eleven exited 0; 21 unique authorized files independently matched architect-authored final bytes, manifest SHA-256, modes and pinned baseline. See [handoffs](handoffs/) and [verification](verification.json). No autonomous design, dependency, test or Git action by executors. Packet preflight caught an ambiguous replacement before dispatch and resolved it centrally.

## #113: explicit recovery for one existing leaf Sheet page

Extend the existing canonical text review to an exact standalone subject-bound Sheet body conflict. Recheck the unfiltered outbox singleton (including hidden subjects), live identity and private editable role, page ID, board scope, current version, author, title/body and original validated root Sheet relation. Keep current clears only the reviewed draft. Apply draft requires a confirmed canonical version rejection, a strictly newer current version, different proposed body and the same eligible leaf relationship; a changed/missing relationship, uncertain receipt outcome, viewer or lost access cannot Apply. Review and decision re-read canonical values; the existing local transaction compares every saved field and either deletes or replaces the conflict with one new immutable body-only request, current expected version, original Sheet parent and reviewedFrom. The normal receipt-backed replay still checks scope, relationship, deterministic receipt/event ID and exact patch. No new IndexedDB store, database version, server-side parent-CAS primitive or automatic rebase. Older uncertain conflicts remain copyable/reviewable but not Apply-eligible without confirmed stale provenance.

Regression examples: prior folder review controls and [Wave124 Sheet tests](../../../../webui/src/features/board/jazz/jazz-offline-sheet-page.test.ts). Both storage engines exercise Keep, Apply, stale reviews, concurrent decisions, hidden queue entries, changed relationship, access loss and exact lost-recovery-acknowledgement retry.

The first installed run revealed a real transport integration defect: the server's documented HTTP 409 Canvas version conflict was stripped by jazz-canvas-api.ts. [First failure](evidence/initial-browser-failure.json). Corrective packet 11 allowlists only this exact code on canonical patch/409; request-ID conflict, arbitrary diagnostic, other status and non-JSON remain uncertain. The real adapter regression passes 10/10; 113 affected tests, final application typecheck and lint rerun passed. The first run is not counted as a pass.

## #112: two existing nested text participants in one initial PDF tail

Extend only the shared folderDocumentTextTailIds validator used by client and server. Up to two ordinary existing folder-nested note IDs may change caption/body in the first text-bearing reconciliation; later tails admit only the acknowledged participants, derived from receipt-bound previous row versions greater than one, even if text is reverted. Previously frozen single-note commands remain replayable and cannot expand the participant set. No wire, ID, fingerprint, receipt, parent graph, document sidecar or final CAS change. A third participant, second note reparenting, folder/PDF metadata or label styling changes are rejected.

New actual BoardPersistence/IndexedDB regression covers one and two participants, exact frozen serialized replay after reopen without recapture. Real Jazz SQLite server tests verify a stale second note leaves the first unchanged, second competing edit untouched, zero new success receipts and unchanged PDF. Valid pair advances both versions 1 to 2; reversion advances both to 3 without permitting a third. Read-only Viewer page-two citation remains v1.

## Qualification

- Frontend: 859 passed, 1 pre-existing skip, 33 files; 113 affected cases rerun after transport correction (not additive). 29 Sheet-page cases. Separate transport suite 10/10.
- Server: 63 passed, 0 failed. Both TypeScript checks and changed-file ESLint pass.
- Shared installed Helium final run exit 0:
  node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --helium --wave125-sheet-recovery-two-note-pdf
- [Sheet recovery](evidence/wave125-offline-sheet-page-result.json): real offline save and restart, independent Editor's competing v2, actual 409 for frozen v1 request, second cold offline restart retains conflict, explicit review and Cancel no write, Apply creates exact replacement at v2, one canonical recovery commit at v3, no offline/extra mutations, independent read-only MCP Viewer and reloaded actual Sheet page. Parent identical.
- [Held edits](evidence/wave125-held-edit-result.json), [raster PDF](evidence/wave125-local-raster-result.json), [local capture](evidence/wave125-local-capture-result.json), [two-note promotion](evidence/wave125-folder-pdf-text-result.json): real inner caption/body and outer body-only changes while committed initial response held; exact frozen initial and tail replay after two cold profile restarts, original note IDs both v2, other rows/PDF/private transcript unchanged, independent Viewer reloads both layers and retains exact page-two citation at document/entity v1; private thread denied.
- [Strict authority audit](evidence/wave125-authority-result.json): zero unexpected legacy calls; three canonical patch requests (one independent competing edit, one rejected original, one recovery), three initial adoption requests, two tail requests, one final verification; no assistant-web/code POST.
- [Machine-readable results](acceptance-results.json).

## Delivery and limits

PRs #243 and #244 merged only after exact-head 72/72 hosted success and CLEAN status; independently verified main tree equality after each merge. Main b0cbfd58187ba73de30152ec6bc97e02d75f5545, #245 retargeted to main. New implementation stacked on #249. Hosted CI and all dependency merges remain mandatory. OCR/model results are controlled disposable fixtures, not live inference; live OCR/Tavily qualification and broader issue scope remain outstanding. No issue closure is implied.
