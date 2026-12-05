# Wave68 10-deletion-lifecycle-fixture
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/2084bdf6f0cd68b596ce0ca3bc7a843152770634
Prior acceptance https://github.com/drunkod/dim0/blob/2084bdf6/docs/migration/wave67/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Actual Better Auth migrated disposable SQLite and real Jazz, never user's existing store. Create two isolated synthetic subjects/passkeys and sessions, preserve B. Confirm global-drain prerequisite, durable work/MCP lease blocks, exact active lease settles, fenced subject cannot open a new session or MCP grant. Interrupt before and after actual provider finalization, reopen Jazz and SQL, verify provider absence and receipt replay. Separately real Helium virtual-passkey independent session exercises signed WebAuthn user verification, exact request and account, old session cannot use proof, replay denied, no destructive endpoint. Register existing CI jobs and both new server fixtures. No actual user account deleted.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-deletion-recovery.test.mjs output/integrations/patchboard/apps/server/test/account-deletion-recovery.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-deletion-recovery.test.mjs output/integrations/patchboard/apps/server/test/account-deletion-recovery.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-deletion-recovery.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave68-reauth-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave68-reauth-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave68-reauth-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave68-reauth-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave68-reauth-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/.github/workflows
/bin/cp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/cmp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/shasum -a 256 output/.github/workflows/patchboard-jazz.yml
