# Wave 83 / 09-title-conflict-compatibility-tests
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
Extend existing test fixtures and keep old assertions. Real IndexedDB cold reopen of exact title entry alongside old body record, wrong subject cannot see title, no mixed patch, invalid title/eligibility, exact lost-response retry, stale remote title preserved and conflict retained, viewer/subject denial sends zero writes, mismatched receipt retains. Live canvas title receipt refresh and no generic write, viewer downgrade leaves canonical label and conflict draft.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-markdown.test.ts output/webui/src/features/board/jazz/jazz-offline-markdown.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-markdown.test.ts output/webui/src/features/board/jazz/jazz-offline-markdown.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-markdown.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/use-jazz-canvas-sync.test.tsx
