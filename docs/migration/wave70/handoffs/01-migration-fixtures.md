# Wave 70 01-migration-fixtures
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/c8223e22c01c294532201427d327a9b3e0e37089
Prior acceptance https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Failed hosted job https://github.com/drunkod/dim0/actions/runs/47371210334/job/145174274800. Migration https://github.com/drunkod/dim0/blob/c8223e22/integrations/patchboard/packages/jazz-schema/migrations/20261204T155403-wave69-checkout-document-quota-472f18ac7b89-86481dd14762.ts#L9 explicitly adds default 1. Add that exact expected field only; retain full deepEqual and all identity/content checks. Integrator runs all three first. No schema or permission change.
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
