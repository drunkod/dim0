# Wave 83 / 05-stale-last-child-regression
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
Real Jazz stale last child on a four-child folder: independently committed update of last child advances canonical version, then old frozen reconcile with edits to first and last must conflict before any write. Compare all canvas/receipt/revision tables before and after, reject duplicate/changed parent/folder before writes, no new grants. Register both new test files in existing required integration command, remove no test.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/wave83-adoption-stale.test.mjs output/integrations/patchboard/apps/server/test/wave83-adoption-stale.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/wave83-adoption-stale.test.mjs output/integrations/patchboard/apps/server/test/wave83-adoption-stale.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/wave83-adoption-stale.test.mjs
