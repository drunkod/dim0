# Wave67 10-account-cleanup-fixture
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/b25962ca07477ec85bdadc88b0577cbc012ab2dc
Prior acceptance https://github.com/drunkod/dim0/blob/b25962ca/docs/migration/wave66/acceptance.md
Architect has verified the issue and exact source; links are human provenance, not browsing tasks. All required implementation bytes are below expected/. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Disposable real Jazz+SQLite two-account integration only. Verify explicit ownership and billing blockers, preflight is read-only and account-scoped, fresh proof/confirmation and mapping checks, durable MCP lease drain after SQLite restart, session/grant removal scoped to A, atomic private cleanup and exact receipt after Jazz restart, independent B board/note/private data/invites preserved. Do not mount production deletion or claim an actual passkey ceremony.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-private-cleanup.test.mjs output/integrations/patchboard/apps/server/test/account-private-cleanup.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-private-cleanup.test.mjs output/integrations/patchboard/apps/server/test/account-private-cleanup.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-private-cleanup.test.mjs
