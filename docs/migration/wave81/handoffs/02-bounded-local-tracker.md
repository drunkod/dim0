# Wave 81 / 02-bounded-local-tracker
Issues: https://github.com/drunkod/dim0/issues/60
Pinned local baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4.
Specification: docs/migration/wave81/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave80/contract.md ; docs/migration/wave80/acceptance.md.
Promote the exact Wave80 tracker implementation, keep old fixture imports as re-export, safe integer seq guard, loopback-only explicitly flagged constructor and prepared invocation wrapper. No state in SQL/Jazz or authorization. The wrapper must preserve exact value/throw, count once across transaction retries and never begin before prepared callback. No production settings modified.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/external-mcp-activity.ts output/integrations/patchboard/apps/server/src/external-mcp-activity.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/external-mcp-activity.ts output/integrations/patchboard/apps/server/src/external-mcp-activity.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/external-mcp-activity.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave80-activity-tracker.ts output/integrations/patchboard/apps/server/test/helpers/wave80-activity-tracker.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave80-activity-tracker.ts output/integrations/patchboard/apps/server/test/helpers/wave80-activity-tracker.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave80-activity-tracker.ts
