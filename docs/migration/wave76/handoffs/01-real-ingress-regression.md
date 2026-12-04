# Wave 76 / 01-real-ingress-regression
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Reproduce through the existing authenticated privateBoardRequest path with isolated Better Auth SQLite, synthetic passkey session and isolated Jazz database. Tracking enabled only in the test process. Observe exact lease inside the account mapping callback, verify the existing 503 and unread prompt, no outbound fetch, then close and independently reopen the durable lease database in a new Node process. Print observed lease rows before asserting the final expected empty state. The same test must fail on Wave75 baseline and pass after packets 02 and 03. No real account deletion or grants.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-managed-unbound-ingress.test.mjs output/integrations/patchboard/apps/server/test/account-managed-unbound-ingress.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-managed-unbound-ingress.test.mjs output/integrations/patchboard/apps/server/test/account-managed-unbound-ingress.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-managed-unbound-ingress.test.mjs
