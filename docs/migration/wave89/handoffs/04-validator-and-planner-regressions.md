# Wave 89 / 04-validator-and-planner-regressions
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 298b237ce204dc26bb9f5a39f037e5895b69957c.
Specification: docs/migration/wave89/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave88/acceptance.md ; prior board-adoption and offline-markdown tests.
Keep all earlier tests including ambiguous omitted destination rejection. Replace obsolete existing-third-folder negative with positive and explicit added-folder rejection. Multi-root 3/10, quota 11, nested invalid, same-child onward, unrelated change, removed target and durable selected C/cancel tests in both engines.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-sibling-move.test.ts output/webui/src/features/board/jazz/jazz-adoption-sibling-move.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-sibling-move.test.ts output/webui/src/features/board/jazz/jazz-adoption-sibling-move.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-sibling-move.test.ts
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/local-note-move.test.ts output/webui/src/features/board/persist/local/local-note-move.test.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/local-note-move.test.ts output/webui/src/features/board/persist/local/local-note-move.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/local-note-move.test.ts
