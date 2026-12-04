# Wave 77 / 02-disposable-store
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Implement only test/helpers/wave77-usage-store.ts using an explicitly supplied disposable DatabaseSync. Install three fixture tables, use prepared SQL keyed by the exact JSON tuple of subject/account, snapshot after quiescence. SQLite WAL and busy_timeout only on supplied fixture DB. Keep rows for inspection; expiry is logical not cleanup. No production schema or DB migration. Accepted cumulative units includes no-ID requests and expired/reaccepted runs; accepted-run records retain current admission epoch. Transaction owned by packet 03.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave77-usage-store.ts output/integrations/patchboard/apps/server/test/helpers/wave77-usage-store.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave77-usage-store.ts output/integrations/patchboard/apps/server/test/helpers/wave77-usage-store.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave77-usage-store.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-usage-store.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-store.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-usage-store.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-store.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-usage-store.test.mjs
