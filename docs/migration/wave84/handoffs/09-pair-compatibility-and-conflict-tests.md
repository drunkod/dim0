# Wave 84 / 09-pair-compatibility-and-conflict-tests
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 2087d458ff00547d5b1f9f43941525e8b97fc844.
Specification: docs/migration/wave84/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave83/acceptance.md ; prior board-adoption and offline-markdown tests.
Extend prior tests, preserving every old assertion. Real memory/IDB journal tests exact key shapes, subject requirement, exclusivity, immutable ACK with both fields, corrupted stored pair unsent, lost ack exact retry, concurrent remote pair and viewer denial, cold reopen with old rows, actual live hook receipt canonical refresh and zero overlay/writes on downgrade.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-markdown.test.ts output/webui/src/features/board/jazz/jazz-offline-markdown.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-markdown.test.ts output/webui/src/features/board/jazz/jazz-offline-markdown.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-markdown.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
