# Wave 85 / 02-nested-validator-regressions
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 3bc257251acd6d927c939cc3df51ceda84e90830.
Specification: docs/migration/wave85/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave84/acceptance.md ; prior board-adoption and offline-markdown tests.
Exact three-row regression, topological order independence, acknowledged body tail, cycle/missing/nonfolder/self/excess depth/layer, immutable parents/folders and metadata, empty nested folders, root-only structural move, 500 and exact 2 MiB limits. Preserve original test files.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts output/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts output/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts
