# Wave 86 / 09-reviewed-geometry-regressions
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
Memory and IndexedDB tests move/size review, cancel, keep current no mutation, exact fresh subject-bound request, independently computed deterministic receipt, lost ack and later canonical edit, stale review/409, denied roles and identity, unsupported/pinned/grouped/missing/minimum, wrong receipts, hidden chained row, old pending arity, cold restart, live hook viewer canonical geometry. Preserve all prior text regression tests.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-geometry-conflicts.test.ts output/webui/src/features/board/jazz/jazz-offline-geometry-conflicts.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-geometry-conflicts.test.ts output/webui/src/features/board/jazz/jazz-offline-geometry-conflicts.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-geometry-conflicts.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
