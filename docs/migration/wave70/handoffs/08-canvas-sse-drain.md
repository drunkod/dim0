# Wave 70 08-canvas-sse-drain
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/c8223e22c01c294532201427d327a9b3e0e37089
Prior acceptance https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Register actual application canvas SSE streams by durable SQL file + verified subject, unregister at close/shutdown, close only after exact deletion fence commits. Preserve per-update auth/role recheck and reconnect denial, track account resolution on SSE opening using worker07's adapter. Real Better Auth cookies and two real loopback HTTP streams in disposable fixture; A closes before heartbeat, B gets independent update, A reconnect 401. Scope single process; no permissions/settings changes and no production deletion.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-identity.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-canvas-stream.ts output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-canvas-stream.ts output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
