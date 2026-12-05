# Wave 77 / 03-admission-transaction
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57.
Specification: docs/migration/wave77/contract.md. Precedent: docs/migration/wave76/contract.md and acceptance.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162 ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; original meter_run unit tests.
Implement synchronous test-only charge inside a single BEGIN IMMEDIATE transaction, including identity validation and entitlement snapshot under writer lock; rollback only actual exceptional failures. If already accepted within TTL return deduped without counters. Increment minute/day/month in order; commit on 429 including refused window increment and preceding increments, skip later windows, do not insert accepted row. Accepted/no-ID behavior, exact account partition, no live meter. Unit tests use real policy limits, not fabricated cap overrides.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave77-durable-meter.ts output/integrations/patchboard/apps/server/test/helpers/wave77-durable-meter.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave77-durable-meter.ts output/integrations/patchboard/apps/server/test/helpers/wave77-durable-meter.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave77-durable-meter.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-usage-admission.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-admission.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-usage-admission.test.mjs output/integrations/patchboard/apps/server/test/assistant-usage-admission.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-usage-admission.test.mjs
