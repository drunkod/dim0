# Wave 77 / 04-clock-expiry
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Implement deterministic UTC minute/day/month buckets and explicit current billing-cycle key. Dedup expires exactly 3600000ms after admission; no TTL renewal on replay. Refuse stale/malformed synthetic cycle instead of guessing its successor. At cycle boundary fixture supplies next authoritative bounds, which isolates new counters; old rows are retained for evidence. Legacy stale-cycle fallback/production expiry/retention require separate review. Tests cover UTC rollover, valid cycle transition, invalid cycle rollback, OSS/Plus uncapped windows and no-ID requests.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave77-usage-clock.ts output/integrations/patchboard/apps/server/test/helpers/wave77-usage-clock.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave77-usage-clock.ts output/integrations/patchboard/apps/server/test/helpers/wave77-usage-clock.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave77-usage-clock.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-usage-clock.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-clock.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-usage-clock.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-clock.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-usage-clock.test.mjs
