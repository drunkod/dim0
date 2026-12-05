# Wave 85 / 09-reviewed-conflict-regression-tests
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 3bc257251acd6d927c939cc3df51ceda84e90830.
Specification: docs/migration/wave85/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave84/acceptance.md ; prior board-adoption and offline-markdown tests.
Memory and real IndexedDB tests: exact review/cancel/keep current isolated; paired/title/body explicit replacement, subject binding, one new ID, no write at decision, lost receipt exact retry, newer canonical edit before decision and post-decision 409/re-review, role/public-read/identity/missing note denial, mismatch receipt, geometry/chain rejection, old pending semantics unchanged, cold reopen, live hook reviewed body fence and zero writes on downgrade.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-conflicts.test.ts output/webui/src/features/board/jazz/jazz-offline-conflicts.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-conflicts.test.ts output/webui/src/features/board/jazz/jazz-offline-conflicts.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-conflicts.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
