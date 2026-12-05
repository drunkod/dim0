# Wave 70 11-ingress-receipt-and-stream-proof
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/c8223e22c01c294532201427d327a9b3e0e37089
Prior acceptance https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
All first-run focused tests passed. Strengthen qualification of the actual authenticated HTTP patch route: real Jazz commit with a test-only lost acknowledgement, assert exact opaque binding persists, replay does not add events or clear the prior unresolved lease. Test two A streams closing while B continues. Proactively attempt every subject stream closure even if one callback throws; surface unconfirmed drain, never bypass durable fence. No production flags or settings changed.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs output/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs output/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
