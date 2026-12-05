# Wave69 07-native-write-admission
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Route every authenticated native mutation through the durable Wave68 account lease boundary before dispatch. Preserve existing authentication and public invite preview. Retain all uncertain failures, timeouts and crashes; no TTL or unconditional release. Tracking flag is default-off while production deletion remains disabled. Also recheck the SSE fence after async role lookup, and map document quota to HTTP 402.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-canvas-stream.ts output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-canvas-stream.ts output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
