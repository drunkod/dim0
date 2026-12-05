# Wave 74 / 01-fixture
Issue https://github.com/drunkod/dim0/issues/131
Baseline local 19ee7c2b6e1309bf80e529fa39f9ef8fc7893d7b.
Precedent https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave73/acceptance.md.
Use the already signed-in disposable browser Owner and the existing typed folder HTTP route. Create parent, child and unrelated sibling. Read canonical snapshots; delete only the child at version 1. No new grants or access to existing user data.
All bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only these commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave74-nested-fixture.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-nested-fixture.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave74-nested-fixture.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-nested-fixture.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave74-nested-fixture.mjs
