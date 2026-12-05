# Wave 76 / 12-normalize-fixture-rows
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Focused server test reached the new worker restart and printed identical row fields; deepStrictEqual failed because node:sqlite returns null-prototype row objects while JSON child output uses ordinary objects. Normalize only the parent fixture row representation with a spread copy. Every field and exact lease ID remains compared. No production change.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs output/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs output/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs
