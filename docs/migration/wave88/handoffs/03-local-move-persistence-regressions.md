# Wave 88 / 03-local-move-persistence-regressions
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 444fec222eae0f39049f3e088f558d09d8be4c61.
Specification: docs/migration/wave88/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave87/acceptance.md ; prior board-adoption and offline-markdown tests.
Memory and real IndexedDB use actual BoardPersistence preview/commit; cancellation, exactly one parent-only op, preservation and frozen journal, stale/forged/adopted/frozen refusal, genuine reopen, invalid layout/second move.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/local-note-move.test.ts output/webui/src/features/board/persist/local/local-note-move.test.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/local-note-move.test.ts output/webui/src/features/board/persist/local/local-note-move.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/local-note-move.test.ts
