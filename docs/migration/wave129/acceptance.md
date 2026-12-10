# Wave129 - same-ID three-record Sheet promotion

Scoped [#112](https://github.com/drunkod/dim0/issues/112), following [Wave128](../wave128/acceptance.md). Pinned base: c3daf4dda69f89831fa6dadee4be7ce6f6f4eb5f. Verified source/fixture Git tree before adding evidence: a8c0fdfa8a9bc61ca856050a9c9292a98608c5ab.

## Exact execution

Ten initial GPT-6-Luna-low workspace-write packets: eight implementation/qualification assignments, one exact #246 rerun evidence assignment and one verified release-queue assignment. All eleven unique files independently verified against architect-authored bytes and SHA-256, modes, exact inventory, model/effort, isolated output roots and pinned baseline. See [handoffs](handoffs/) and [verification](verification.json). No worker design, build, dependencies, tests, Git actions or merge authority.

## Contract

CodeGraph traced sheetSubpageAdoptionTailIds to captureEntities, validateProtectedAdoptionTail, adoptCapturedJazzBoard, authorizedPrivateBoardRequest, reconcileBoardAdoptionTail and verifyAdoptedDocumentCapture; existing LocalSheetSyncAction already routes by exact board and note ID. Only the shared validator and server reconciliation/verifier need production changes. No change to initial or tail wire fields, persistence, IDB, fingerprint, routes, Sheet header, legacy fallback or schema.

The shared validator admits exactly two or three live asset-free group-free Sheet records in one board. Follow exactly one root and exactly one child at every step, preserving original raw IDs and parent links; no mixed folder parent, aliases, cycles, branches, additions or removal. Input order is irrelevant. Root and middle (if present), including content/page references and metadata, are immutable at version 1. Only terminal leaf standalone bounded Markdown may change or clear. Frozen pairs cannot widen into triples, and triples cannot collapse. Earlier valid pair commands retain their existing wire bytes and accepted semantics.

Existing server transaction still fences the exact canonical baseline against original/latest receipt and checks all live rows before writes. The owner-only final verifier now binds the original receipt count to the actual admitted count, validates complete actual chain against original capture, and verifies the latest receipt digest, both parent relationships and immutable ancestor versions inside one read transaction. Client separately requires exact full canonical snapshot before existing registry CAS. Exact historical replay preserved. No claim of distributed atomicity between server verification and local registry CAS.

## Acceptance

- 82/82 frontend tests across 15 files. Old pair regression retained. New shared matrix checks all input permutations and both supported chain sizes; real IndexedDB regression exercises absent/tail edits, exact pending command replay after reopen, rejected verifier and canonical parent mismatch preserve local authority, old pair cannot expand, and unsupported captures stay recoverable.
- 64/64 server tests. Exact three-record receipt, immutable root and middle, one leaf advance, cold SQLite replay, sequence-only acknowledgement, Viewer denial, wrong receipt count, seven stale/corrupt cases (root, middle, leaf, middle link, leaf link, extra participant, missing middle), all reject without partial rows/revisions/receipts. Final application/server TypeScript and focused lint passed.
- Installed Helium, one shared focused journey, actual root/middle/leaf created through local editor; actual header Enable Sync from nested leaf; held then lost initial acknowledgement; another same-profile tab saves only leaf; cold restart and exact replay; lost tail acknowledgement; second cold restart; exact frozen replay and receipt-bound verifier; root v1, middle v1, leaf v2; same nested leaf opens without manually navigating to the expected synced route. Independent account denied before explicit share, then read-only Viewer traverses both page references, reloads leaf, and reads all three exact canonical rows via MCP list/get. Zero unexpected legacy authority calls. Three initial requests, two tail requests, one verify-capture. [Browser evidence](evidence/wave129-nested-sheet-adoption-result.json), [authority evidence](evidence/wave129-authority-result.json), [machine-readable results](acceptance-results.json).

## Release and limits

[Targeted #246 rerun](246-targeted-rerun.md) accepted at exact unchanged head after original attempt finished 71/72, sole failed job 145949327542. Attempt 2 queued at last confirmed dispatch query; no fresh result inferred. No speculative timeout correction, policy change, or merge. [Exact release queue](release-queue.md) verifies all adjacent bases and Git ancestry. New draft stacks on #253. Merge order #246 through #253 then Wave129 only after fresh 72/72 exact-head and CLEAN gates.

Bounded asset-free straight chains only; arbitrary deeper or branching Sheets, mixed content/hierarchy, and additions during a frozen promotion remain unsupported. Broader #112 requirements and live provider acceptance remain outstanding. No issue is closed.
