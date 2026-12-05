# Wave 77 / 05-injected-metered-port
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Implement test/helpers/wave77-metered-port.ts only; adapt the existing injected managed route port to synthetic policy + durable meter + controlled callback. No direct network, no production route binding, no new billing flags. The already existing HTTP catalog prefilter still runs before port; once called, charge then choose model, 429 before dispatch and preserve accepted accounting on provider exception. Check abort before charge and after charge before dispatch; never refund accepted run. Catalog never promises quota. Test actual HTTP request helper, quota retry and separate provider counts, missing ID, subject mismatch, unbound unchanged.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts output/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts output/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave77-metered-port.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-usage-transport.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-transport.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-usage-transport.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-transport.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-usage-transport.test.mjs
