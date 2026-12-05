# Wave 75 / 01-server-contract
Issue https://github.com/drunkod/dim0/issues/118
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
Add only a fail-closed authenticated account transport boundary. Production invocation has NO inference port, regardless of environment or existing legacy JWT. GET reports empty availability; POST rejects before reading input. A direct, explicitly injected disposable port exercises the contract in tests only. Never mint legacy credentials, bypass metering or create a new grant. Identity is from the existing verified session; expected headers are fences only. Require exact same-origin POST and allowlisted model including explicit auto. Return sanitized status only. Keep both existing auth and drain wrappers intact.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/assistant-managed-model-route.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs output/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs output/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-managed-model-route.test.mjs
