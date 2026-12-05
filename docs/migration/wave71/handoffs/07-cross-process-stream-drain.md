# Wave 71 07-cross-process-stream-drain
Issue https://github.com/drunkod/dim0/issues/134
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline 8f166fcf7def8a54b53fd064f7f3dc15d6155ea8; docs/migration/wave70/acceptance.md. Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Track stream lifetime as an existing durable account work lease while the existing opt-in drain flag is enabled; atomic reserve before response, settle only after closure, no lease TTL. Poll the shared auth SQLite file for active subjects every 250ms; same-process immediate close preserved, read failures fail closed. Unregister and stop timer when the last stream closes. If closure fails or a process dies before acknowledging it, retain durable blocker. Existing SSE membership/session checks preserved. Update Wave70 test to assert the stronger invariant: tracked A streams keep A blocked until close, independent B stream retains its own lease. No production setting changes.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-read-streams.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-canvas-stream.ts output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-canvas-stream.ts output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-canvas-stream.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-canvas-sse-drain.test.mjs
