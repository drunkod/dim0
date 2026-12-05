# Wave 84 / 06-exact-pair-journal-and-decoder
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 2087d458ff00547d5b1f9f43941525e8b97fc844.
Specification: docs/migration/wave84/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave83/acceptance.md ; prior board-adoption and offline-markdown tests.
Persist exact pair alongside existing four single-field shapes. Exact sorted keys, bounded nonblank asset-free title and bounded asset-free body (empty body valid), subject binding inherited via title, exclusivity inherited. Runtime shape decoder shared by enqueue/replay. ACK for pair additionally requires exact receipt board/kind/payload ID/version/title/body, and stored immutable patch matches both fields/key set; preserve historical ACK paths.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/idb.ts output/webui/src/features/board/persist/local/idb.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/idb.ts output/webui/src/features/board/persist/local/idb.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/idb.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-note-outbox.ts
