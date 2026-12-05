# Wave 77 / 06-same-run-race
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Create child process and parent coordination helpers under test/helpers. Parent creates disposable store and releases two ready child workers with one barrier; each opens its own SQLite connection, calls the real route with the injected metered port and a controlled local callback, returns HTTP status and provider-call count, closes and exits. New worker after restart must preserve one accepted unit across same UUID, but callback execution count is separate. Same ID in another exact account independently admitted. No external provider or credentials. All fixture children are bounded and cleaned up.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave77-usage-worker.mjs output/integrations/patchboard/apps/server/test/helpers/wave77-usage-worker.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave77-usage-worker.mjs output/integrations/patchboard/apps/server/test/helpers/wave77-usage-worker.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave77-usage-worker.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave77-usage-race.mjs output/integrations/patchboard/apps/server/test/helpers/wave77-usage-race.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave77-usage-race.mjs output/integrations/patchboard/apps/server/test/helpers/wave77-usage-race.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave77-usage-race.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-usage-same-run-race.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-same-run-race.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-usage-same-run-race.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-same-run-race.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-usage-same-run-race.test.mjs
