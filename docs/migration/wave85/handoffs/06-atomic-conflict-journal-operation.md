# Wave 85 / 06-atomic-conflict-journal-operation
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 3bc257251acd6d927c939cc3df51ceda84e90830.
Specification: docs/migration/wave85/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave84/acceptance.md ; prior board-adoption and offline-markdown tests.
Add optional reviewedFrom request provenance to same IDB record (no schema upgrade). Validate exact ordinary text patch and immutable conflict fields; exact subject/account/board, canonical reviewed version, fresh ID, only one same-entity entry including hidden rows. Atomic IDB compare-and-delete for keep-current, compare-and-replace for Apply (new pending row subject-bound with exact old fields and new request/version). Never touch old pending chain or geometry. Strict text listing/exclusivity/ACK includes new reviewed body-only row and exact receipt ID/event, version, board and field values.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/idb.ts output/webui/src/features/board/persist/local/idb.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/idb.ts output/webui/src/features/board/persist/local/idb.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/idb.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-note-outbox.ts
