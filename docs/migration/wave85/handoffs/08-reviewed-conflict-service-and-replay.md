# Wave 85 / 08-reviewed-conflict-service-and-replay
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 3bc257251acd6d927c939cc3df51ceda84e90830.
Specification: docs/migration/wave85/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave84/acceptance.md ; prior board-adoption and offline-markdown tests.
Review exact stored conflict only with verified bound identity, expected-account live GET, writable nonpublic role, exact current ordinary node and version. Re-read and compare before choice, guard until IDB commit. Keep current no request; Apply persists new fresh request only, normal journal dispatch. Strict reviewed replacement replay (including body-only) verifies identity before/after, fresh board role check, exact receipt payload and account header; existing retry/409 paths retained. Live hook uses strict exclusive fence, no overlay; legacy single body/geometry pending semantics unchanged.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-conflicts.ts output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-conflicts.ts output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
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
