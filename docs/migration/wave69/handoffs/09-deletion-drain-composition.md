# Wave69 09-deletion-drain-composition
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Compose durable native and MCP write checks with repeated exact subject Jazz revocation. Supply this callback to existing betterAuthDeletionPort/recoverPreparedDeletion only in controlled integration; keep destructive production route unmounted. A pre-existing receipt does not bypass new revocation on restart.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-global-drain.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-global-drain.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-global-drain.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-global-drain.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-global-drain.ts
