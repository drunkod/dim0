# Wave 81 / 08-negative-and-authorized-route
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/134
Pinned local baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4.
Specification: docs/migration/wave81/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave80/contract.md ; docs/migration/wave80/acceptance.md.
Separate disposable Jazz fixture with same original synthetic SQL grant: no extra grants. Idle grant, tools/list, no write admission, wrong board, foreign entity, duplicate create, stale CAS, invalid graph and Viewer role produce no telemetry starts; direct native manual create/update also zero. Telemetry begin/complete/close faults do not change successful real callback result; pure wrapper after-prepared throw stays unknown. Actual Better Auth session/Jazz route fixture checks default-off/loopback flag, nonmember/identity/method/query/origin denials and no-store/allowlist; not live OAuth. Preserve old assertions.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-negative.mjs output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-negative.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-negative.mjs output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-negative.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave81-mcp-activity-negative.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/external-mcp-activity-route.test.mjs output/integrations/patchboard/apps/server/test/external-mcp-activity-route.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/external-mcp-activity-route.test.mjs output/integrations/patchboard/apps/server/test/external-mcp-activity-route.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/external-mcp-activity-route.test.mjs
