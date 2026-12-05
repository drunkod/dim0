# Wave 72 05-crashed-stream-reproduction
Issue https://github.com/drunkod/dim0/issues/134
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline b4713143e86ed6e2a4ac2d954092f74702c277bb; docs/migration/wave71/acceptance.md. All analysis and Git comparisons are ALREADY completed by the architect. This directory is intentionally not a Git repository. The exact final files are supplied under expected/. Links are human provenance, not browsing tasks. No network, independent design, inspection of external paths, edits, builds, tests, commits, pushes, merges or permissions changes. Execute ONLY these exact copy and comparison commands.
Actual Better Auth sessions and real handlePrivateCanvasStream in parent and disposable child, shared auth SQLite; distinct isolated Jazz stores for the independent boards to avoid opening one store twice. Verify exact active lease matches worker UUID, abrupt child exit before ack leaves durable lease, fence then restart child and deny re-open; independent parent SSE continues with actual Jazz version 2 update. No actual account cleanup. No production recovery because durable supervisor attestation is missing.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave72-stream-crash-worker.mjs output/integrations/patchboard/apps/server/test/helpers/wave72-stream-crash-worker.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave72-stream-crash-worker.mjs output/integrations/patchboard/apps/server/test/helpers/wave72-stream-crash-worker.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave72-stream-crash-worker.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-stream-crash.test.mjs output/integrations/patchboard/apps/server/test/account-stream-crash.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-stream-crash.test.mjs output/integrations/patchboard/apps/server/test/account-stream-crash.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-stream-crash.test.mjs
