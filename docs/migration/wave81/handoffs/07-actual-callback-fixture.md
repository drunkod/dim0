# Wave 81 / 07-actual-callback-fixture
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/57, https://github.com/drunkod/dim0/issues/134
Pinned local baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4.
Specification: docs/migration/wave81/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave80/contract.md ; docs/migration/wave80/acceptance.md.
Reuse existing catalog-mcp-lease synthetic grant only; SDK in-memory linked transport registers the same callback factories used in private-mcp. Existing SQL admission, protected lease and AsyncLocalStorage pattern exercised, actual disposable Jazz membership and canonical domain. Two overlapping create/update waits held after real commit before acknowledgement; assert active 2 then 1 then recent, exact original reply and canonical id/version/actor. No new grant creation or external OAuth; existing catalog assertions preserved. Shared test fixture and positive proof owned here.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs output/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs output/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-positive.mjs output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-positive.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-positive.mjs output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-positive.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-positive.mjs
