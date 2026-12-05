# Wave 86 / 07-geometry-journal-and-receipt-replay
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
Generalize existing atomic conflict transaction behind separate text/geometry entrypoints. Exact valid patch keys and numeric bounds; same immutable old ID/scope/state/version/request/values, sole entity row incl hidden entries. Subject-bound reviewed rows; deterministic format receipt identity SHA256 namespace+NUL+board/account/request, single metadata record/version/writer/replayed, exact journal ack. Existing format endpoint expected-account optional header, same online identity and role pre/post, revalidate eligibility at unchanged version only; never rebase lost-ack request. Both live/offline replay consumers use actual receipt. Historical formats unchanged.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-note-outbox.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-canvas-api.ts output/webui/src/features/board/jazz/jazz-canvas-api.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-canvas-api.ts output/webui/src/features/board/jazz/jazz-canvas-api.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-canvas-api.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-note-outbox-replay.ts output/webui/src/features/board/jazz/jazz-note-outbox-replay.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-note-outbox-replay.ts output/webui/src/features/board/jazz/jazz-note-outbox-replay.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-note-outbox-replay.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-markdown.ts output/webui/src/features/board/jazz/jazz-offline-markdown.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-markdown.ts output/webui/src/features/board/jazz/jazz-offline-markdown.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-markdown.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.ts output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.ts output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts
