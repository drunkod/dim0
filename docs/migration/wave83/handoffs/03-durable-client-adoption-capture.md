# Wave 83 / 03-durable-client-adoption-capture
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
Use BoardPersistence.capture, real IndexedDbEngine snapshot/oplog and sync_meta rows. Existing capture/reconcile function with mock transport lost response, two distinct body-only updates persisted on one board. Close and reopen IDB, capture exact IDs/content, verify frozen initial + pending command unchanged and retry without recapture. This is a local storage/command test, not external service proof.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-many-journal.test.ts output/webui/src/features/board/jazz/jazz-adoption-many-journal.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-many-journal.test.ts output/webui/src/features/board/jazz/jazz-adoption-many-journal.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-many-journal.test.ts
