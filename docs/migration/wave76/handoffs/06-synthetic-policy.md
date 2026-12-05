# Wave 76 / 06-synthetic-policy
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Implement only the synthetic account-policy adapter in test/helpers and deterministic unit tests. Use the existing pure Jazz effectiveBilling calculation on synthetic rows, never a real Db or environment billing flag. Require exact subject/account pair; catalog includes only configured allowed canonical model IDs; decision clamps auto to allowed reachable models. Unknown/denied tier=403, allowed but unconfigured=503. Do not expose a production adapter or change route behavior.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave76-managed-policy.ts output/integrations/patchboard/apps/server/test/helpers/wave76-managed-policy.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave76-managed-policy.ts output/integrations/patchboard/apps/server/test/helpers/wave76-managed-policy.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave76-managed-policy.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-managed-policy.test.mjs output/integrations/patchboard/apps/server/test/assistant-managed-policy.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-managed-policy.test.mjs output/integrations/patchboard/apps/server/test/assistant-managed-policy.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-managed-policy.test.mjs
