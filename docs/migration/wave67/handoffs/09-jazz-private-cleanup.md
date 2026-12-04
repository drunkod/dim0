# Wave67 09-jazz-private-cleanup
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/b25962ca07477ec85bdadc88b0577cbc012ab2dc
Prior acceptance https://github.com/drunkod/dim0/blob/b25962ca/docs/migration/wave66/acceptance.md
Architect has verified the issue and exact source; links are human provenance, not browsing tasks. All required implementation bytes are below expected/. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Implement the unmounted idempotent Jazz cleanup transaction from the account disposition and identity contracts. Check exact quiesced intent before reading or writing, block owned boards/workspaces and paid obligations, delete only account-scoped private rows and memberships/targeted invites/cursors, keep independent boards and shared attribution. Commit one exact request receipt with cleanup counts. Never claim identity finalized; no production route. Do not design new behavior.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts output/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts output/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts
