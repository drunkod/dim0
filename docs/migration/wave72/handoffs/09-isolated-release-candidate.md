# Wave 72 09-isolated-release-candidate
Issue https://github.com/drunkod/dim0/issues/130
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline b4713143e86ed6e2a4ac2d954092f74702c277bb; docs/migration/wave71/acceptance.md. All analysis and Git comparisons are ALREADY completed by the architect. This directory is intentionally not a Git repository. The exact final files are supplied under expected/. Links are human provenance, not browsing tasks. No network, independent design, inspection of external paths, edits, builds, tests, commits, pushes, merges or permissions changes. Execute ONLY these exact copy and comparison commands.
Prepare only the exact newer newsletter adapter blob from #216 and the three isolated migration expectations from b5910696, onto the preserved Wave71 baseline. The architect already computed the combined source tree using a temporary Git index and checked no other source changes. The worker copies only supplied files; no merge, ref mutation, remote operation or independent decisions.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs output/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs output/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/typed-record-migration.test.mjs output/integrations/patchboard/apps/server/test/typed-record-migration.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/typed-record-migration.test.mjs output/integrations/patchboard/apps/server/test/typed-record-migration.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/typed-record-migration.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/typed-view-migration.test.mjs output/integrations/patchboard/apps/server/test/typed-view-migration.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/typed-view-migration.test.mjs output/integrations/patchboard/apps/server/test/typed-view-migration.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/typed-view-migration.test.mjs
/bin/mkdir -p output/backend/topix/agents/newsfeed
/bin/cp expected/backend/topix/agents/newsfeed/jazz_service.py output/backend/topix/agents/newsfeed/jazz_service.py
/usr/bin/cmp expected/backend/topix/agents/newsfeed/jazz_service.py output/backend/topix/agents/newsfeed/jazz_service.py
/usr/bin/shasum -a 256 output/backend/topix/agents/newsfeed/jazz_service.py
/bin/mkdir -p output/docs/migration/wave72
/bin/cp expected/docs/migration/wave72/delivery-candidate.json output/docs/migration/wave72/delivery-candidate.json
/usr/bin/cmp expected/docs/migration/wave72/delivery-candidate.json output/docs/migration/wave72/delivery-candidate.json
/usr/bin/shasum -a 256 output/docs/migration/wave72/delivery-candidate.json
