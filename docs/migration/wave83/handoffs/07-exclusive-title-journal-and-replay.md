# Wave 83 / 07-exclusive-title-journal-and-replay
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
Exact title-only record extension; old records remain unchanged and no store migration. Require original subject on title, same account+board+entity+version+request ID. Exclusive per note, even against existing body/geometry; no mixed field chain. Existing patch command with expected-account header, strict title receipt including identity checks before/after request; retained on unknown, stale/denied conflict. Downloaded historical role revalidated; live pending fence blocks generic writes and refreshes canonical title after receipt; no new API or permissions.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/idb.ts output/webui/src/features/board/persist/local/idb.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/idb.ts output/webui/src/features/board/persist/local/idb.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/idb.ts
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
