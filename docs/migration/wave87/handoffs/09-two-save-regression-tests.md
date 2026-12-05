# Wave 87 / 09-two-save-regression-tests
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Memory and IndexedDB: append CAS/race, exact old row unchanged, effective values and revert, title-only and paired successors, no third, old body/geometry exclusive, no-op, hidden predecessor, ordered receipt replay, first conflict retains second, changed role/subject/account, stale second CAS, wrong receipt, actual close/reopen, live hook canonical read-after-write. Existing tests unchanged.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-title-chain.test.ts output/webui/src/features/board/jazz/jazz-offline-title-chain.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-title-chain.test.ts output/webui/src/features/board/jazz/jazz-offline-title-chain.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-title-chain.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
