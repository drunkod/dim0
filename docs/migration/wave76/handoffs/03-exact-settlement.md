# Wave 76 / 03-exact-settlement
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d.
Read-only source references: https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/router/ai.py ; https://github.com/drunkod/dim0/blob/c8223e22/backend/topix/api/utils/rate_limit/policy.py ; local docs/migration/wave75/acceptance.md and docs/migration/wave76/contract.md.
Wire the exact existing lease from authorizedPrivateBoardRequest into the unbound route, and consume only its internal proof in runNativeAccountRequest before the unchanged generic terminal-status branch. Never settle any other 503; no TTL, process-absence or caller-supplied evidence. Existing exact-id/subject SQLite deletion, deletion fencing, admission, generic response behavior and production rollout switches remain unchanged. No production inference port bound.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
