# Wave 84 / 02-multi-folder-validator-boundaries
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 2087d458ff00547d5b1f9f43941525e8b97fc844.
Specification: docs/migration/wave84/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave83/acceptance.md ; prior board-adoption and offline-markdown tests.
New isolated validator fixtures with populated root folders and immutable empty sibling, 2/5/497 children, total 500/501 and 2 MiB exact boundary. Reject duplicate/foreign IDs, changed parent and folder, group/asset/type/size violation, preserve legacy two-folder single-child move and replay without body change.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts output/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts output/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts
