# Wave 60 04-real-jazz-admission-replay
Issue https://github.com/drunkod/dim0/issues/112
Pinned source https://github.com/drunkod/dim0/tree/0131804d3c3aab843368e4ac185a0e6d9eaa56a5
Existing server route calls shared validator and reconcile transaction verifies all canonical rows before mutations, including untouched third child. Empty sequence-only receipt uses existing unchanged-row path. Do not change transaction, schema, receipt or role semantics. Add real Jazz tests for immutable folder, replay after store restart, viewer denial, stale third child and zero partial changes.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/board-adoption.test.mjs output/integrations/patchboard/apps/server/test/board-adoption.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/board-adoption.test.mjs output/integrations/patchboard/apps/server/test/board-adoption.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/board-adoption.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/board-adoption-reconcile.ts output/integrations/patchboard/apps/server/src/board-adoption-reconcile.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/board-adoption-reconcile.ts output/integrations/patchboard/apps/server/src/board-adoption-reconcile.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/board-adoption-reconcile.ts
