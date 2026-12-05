# Wave68 07-passkey-reauth
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/2084bdf6f0cd68b596ce0ca3bc7a843152770634
Prior acceptance https://github.com/drunkod/dim0/blob/2084bdf6/docs/migration/wave67/134-deletion-disposition.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Original account deletion https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/users.py#L460-L468 and installed @better-auth/passkey 1.7.1 index.mjs verifyPasskeyAuthentication (432-515). Explicit prepare on authenticated session; exact subject/account/request TTL; use actual installed authentication.afterVerification with verification.authenticationInfo.userVerified, canonical credentialID ownership, AsyncLocalStorage binds exact HTTP call. After verified provider returns a new session, persist proof only if same mapped subject/session. GET proof status only; no destructive HTTP method. Worker 08 owns shared ingress/DB installation. Flag defaults off. Better Auth session-create before hook denies fenced subjects; all ordinary login remains unchanged. No proof from caller timestamps, session age alone or JSON.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/private-auth
/bin/cp expected/integrations/patchboard/apps/server/src/private-auth/auth.ts output/integrations/patchboard/apps/server/src/private-auth/auth.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-auth/auth.ts output/integrations/patchboard/apps/server/src/private-auth/auth.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-auth/auth.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-reauth.ts
