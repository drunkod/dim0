# Wave 74 / 05-http-replay
Issue https://github.com/drunkod/dim0/issues/131
Baseline local 19ee7c2b6e1309bf80e529fa39f9ef8fc7893d7b.
Precedent https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave73/acceptance.md.
Replay the exact successful native command with the same request ID through the authenticated existing HTTP adapter. Verify original receipt, no extra live child, same version, parent and sibling unchanged. No MCP grant creation.
All bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only these commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave74-restore-http-replay.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-restore-http-replay.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave74-restore-http-replay.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-restore-http-replay.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave74-restore-http-replay.mjs
