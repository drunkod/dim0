# Wave 82 / 07-shared-fixture-and-real-server
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/57, https://github.com/drunkod/dim0/issues/134
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Factor the existing SDK factory, not the grant. Same original catalog-mcp-lease test inserts its one synthetic row exactly once; optional browser subtest receives existing sql/grant/admit, no OAuth credentials or additional grant. Real loopback startBoardServer + actual Better Auth session/canvas SSE/native route with same tracker/db used by SDK factories. Existing disposable session fixture pattern, no real login. Actual Jazz board uses existing synthetic grant board ID and resolved actor; static SPA handler only test, no OAuth/MCP issuer or production config. Restart creates a new server/Jazz instance same data path/port and new epoch. No new external access.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-fixture.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs output/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs output/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/catalog-mcp-lease.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave82-local-activity-server.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-local-activity-server.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave82-local-activity-server.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-local-activity-server.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave82-local-activity-server.mjs
