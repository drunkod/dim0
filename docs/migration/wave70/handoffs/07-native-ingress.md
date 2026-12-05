# Wave 70 07-native-ingress
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/c8223e22c01c294532201427d327a9b3e0e37089
Prior acceptance https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Route authorized GETs and OAuth consent approval/page through existing optional durable tracking; preserve provider request and consent checks. Record worker instance and optional immutable operation identity in the existing SQL lease (additive, no privilege changes). The action receives the exact lease; parsed native patch binds via worker09 helper. Active marker is cleared separately from durable settlement. Real Better Auth fixture tests held /me and boards GET before account resolution and independent account isolation.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-native-work.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs output/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs output/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-native-ingress.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-deletion-fence.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src/private-auth
/bin/cp expected/integrations/patchboard/apps/server/src/private-auth/http.ts output/integrations/patchboard/apps/server/src/private-auth/http.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-auth/http.ts output/integrations/patchboard/apps/server/src/private-auth/http.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-auth/http.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src/private-auth
/bin/cp expected/integrations/patchboard/apps/server/src/private-auth/oauth-ui.ts output/integrations/patchboard/apps/server/src/private-auth/oauth-ui.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-auth/oauth-ui.ts output/integrations/patchboard/apps/server/src/private-auth/oauth-ui.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-auth/oauth-ui.ts
/bin/mkdir -p output/docs/migration/wave70
/bin/cp expected/docs/migration/wave70/134-ingress-review.md output/docs/migration/wave70/134-ingress-review.md
/usr/bin/cmp expected/docs/migration/wave70/134-ingress-review.md output/docs/migration/wave70/134-ingress-review.md
/usr/bin/shasum -a 256 output/docs/migration/wave70/134-ingress-review.md
