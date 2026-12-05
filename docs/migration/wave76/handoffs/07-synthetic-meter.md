# Wave 76 / 07-synthetic-meter
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Test-only in-memory deterministic ledger; no production DB, billing rows or live service. Reproduce sequential UTC minute/day/month (or cycle) checks and increments, first admitted logical run dedup by exact scope+run ID for 3600s, missing ID always charged, rejected first run never marked admitted, provider uncertainty retains charge. Original meter dependency occurs before model resolution; model tier/provider denial after an accepted charge retains that unit. Use exact fixture IDs, fake clock, and no automatic provider retry. No durable production ledger or public run-ID admission claimed.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave76-managed-meter.ts output/integrations/patchboard/apps/server/test/helpers/wave76-managed-meter.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave76-managed-meter.ts output/integrations/patchboard/apps/server/test/helpers/wave76-managed-meter.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave76-managed-meter.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-managed-meter.test.mjs output/integrations/patchboard/apps/server/test/assistant-managed-meter.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-managed-meter.test.mjs output/integrations/patchboard/apps/server/test/assistant-managed-meter.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-managed-meter.test.mjs
