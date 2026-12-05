# Wave 76 / 04-two-account-lease-proof
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Exercise real runNativeAccountRequest with exact request objects and disposable shared SQLite, one unbound 503, one injected port whose dispatched turn loses acknowledgement, a generic forged 503 with identical JSON, and a thrown timeout. Verify only the known unbound lease disappears, and second-account sentinel and subsequent successful request remain independent. Close DB and reopen in a distinct worker process, checking exact durable rows and worker incarnation. Unit check copied Request/Response, new lease object, wrong subject, and repeated marker consumption. No actual provider, account deletion or grants.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs output/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs output/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-managed-lease-settlement.test.mjs
