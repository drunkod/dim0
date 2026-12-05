# Wave69 10-combined-deletion-regression
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Disposable actual migrated Better Auth, real Jazz core, two authenticated fixture-host SDK clients, held native mutation, durable MCP lease, fenced later requests, independent unknown lease and account isolation. Revoke exact subject, test A sign-out and B read, interrupt cleanup before/after provider finalization and reopen same SQL/Jazz. No production deletion or real account. Add all new focused tests to CI.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs output/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs output/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
