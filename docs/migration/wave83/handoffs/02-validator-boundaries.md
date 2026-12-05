# Wave 83 / 02-validator-boundaries
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
New frontend shared validator tests. Direct raw node payload fixtures for 4,5,499 children and count overflow; verify unchanged allowed and sorted IDs, reject duplicate, changed parent/folder, asset/body and structural changes. Existing 2 MiB serialized capture cap tested exactly and +1 byte with body limits still valid. No change to prior tests.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts output/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts output/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts
