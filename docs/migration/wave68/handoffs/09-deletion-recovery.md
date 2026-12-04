# Wave68 09-deletion-recovery
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/2084bdf6f0cd68b596ce0ca3bc7a843152770634
Prior acceptance https://github.com/drunkod/dim0/blob/2084bdf6/docs/migration/wave67/134-deletion-disposition.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Original provider source: installed better-auth 1.7.1 internal-adapter.mjs deleteUser deletes session/account/user; plugin tables passkey/oauthAccessToken/oauthRefreshToken/oauthConsent explicitly scoped. Block account-owned OAuth clients instead of cascading other users. Unmounted coordinator requires trusted global quiescence port, verifies durable intent and Jazz cleanup receipt before invoking provider finalization; if process interrupted after deletion but before final receipt, provider readback proves absence and avoids duplicate delete. Persist finalization receipt and remove exact mapping/reauth only after confirmed provider absence; keep admission fence tombstone. No real account deletion, no production job/route activation.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-recovery.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-recovery.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-recovery.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-recovery.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-recovery.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/better-auth-deletion-port.ts output/integrations/patchboard/apps/server/src/account-adapters/better-auth-deletion-port.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/better-auth-deletion-port.ts output/integrations/patchboard/apps/server/src/account-adapters/better-auth-deletion-port.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/better-auth-deletion-port.ts
