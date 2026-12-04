# Wave 63 01-topic-schema-and-upgrade-fixture
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/325a37af8464c600424d5b2e5431743252b4877b
Wave62 specification and proof https://github.com/drunkod/dim0/blob/325a37af/docs/migration/wave62/acceptance.md
Add defaults version 1, deleted false, createFingerprint empty to Wave62 table; new immutable receipt table with owner, exact subscription ID, request ID, digest, committed version, deleted flag. Existing table index unchanged. Both policies deny all direct client access to receipt table. Copy exact pinned Wave62 generated binding/app/private policy as source-only migration fixture (standard prior fixture pattern test/canvas-patch-migration.test.mjs). Integrator generates migration and checks schema history; do not generate or edit fixture. No imported legacy database.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/schema.ts
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema
/bin/cp expected/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.generated.ts output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.generated.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.generated.ts output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.generated.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.generated.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema
/bin/cp expected/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.app.json output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.app.json
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.app.json output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.app.json
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/jazz.app.json
/bin/mkdir -p output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema
/bin/cp expected/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/private.permissions.json output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/private.permissions.json
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/private.permissions.json output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/private.permissions.json
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/fixtures/pre-topic-mutations-schema/private.permissions.json
