# Wave 87 / 07-strict-text-replay-order
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Every strict text request independently checks current online identity and live writable nonpublic board with expected-account header before dispatch, keeping exact immutable expectedVersion and receipt validation. Live consumer checks all-scope exact pending head before submit; after each strict text receipt durably acknowledge then refresh canonical snapshot before next flush; no generic writer or automatic rebase. Existing geometry/body transport unchanged.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-note-outbox-replay.ts output/webui/src/features/board/jazz/jazz-note-outbox-replay.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-note-outbox-replay.ts output/webui/src/features/board/jazz/jazz-note-outbox-replay.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-note-outbox-replay.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.ts output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.ts output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts
