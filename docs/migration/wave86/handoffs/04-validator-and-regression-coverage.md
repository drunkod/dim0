# Wave 86 / 04-validator-and-regression-coverage
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
Retain all prior validator boundaries; old title-rejection assertions now reject label metadata changes, because title-only editing is intentional new scope. Add positive title-only/pair, absent label creation/clear, sequential acknowledged title, exact limit and negative styling/asset/reparent/mixed move. Register actual Jazz tests in required suite.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts output/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts output/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-many-children.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts output/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts output/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-multi-folder.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts output/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts output/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-nested-hierarchy.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-nested-title.test.ts output/webui/src/features/board/jazz/jazz-adoption-nested-title.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-nested-title.test.ts output/webui/src/features/board/jazz/jazz-adoption-nested-title.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-nested-title.test.ts
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
