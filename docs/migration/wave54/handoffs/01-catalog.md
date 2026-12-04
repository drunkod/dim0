# Wave 54 01-catalog
Pinned source: https://github.com/drunkod/dim0/blob/3e6d92c8b4e03099229e780eb26c9967875fdba0/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs
Issue: https://github.com/drunkod/dim0/issues/133
Prior acceptance: https://github.com/drunkod/dim0/blob/3e6d92c8b4e03099229e780eb26c9967875fdba0/docs/migration/wave53/acceptance.md
Hosted failure: https://github.com/drunkod/dim0/actions/runs/47279607626/job/144861691950
The additive migration explicitly adds private visibility and version 1. Update only the board row expectation. Preserve exact deep equality, existing account IDs, member rows, record versions, receipts, and reopen checks.
The complete replacement file is authored by the architect. Execute only these exact commands and stop. No independent editing, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs output/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs output/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/typed-catalog-migration.test.mjs
