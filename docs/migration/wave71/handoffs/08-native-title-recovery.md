# Wave 71 08-native-title-recovery
Issue https://github.com/drunkod/dim0/issues/134
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline 8f166fcf7def8a54b53fd064f7f3dc15d6155ea8; docs/migration/wave70/acceptance.md. Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Use boardTitleOperationIdentity and existing atomic title receipt (grant-write-drain.ts rename_board_title case). Bind native lease before dispatch. Server-only recovery requires exact durable fence, mapping and terminated worker instance, no active local work, full receipt identity/fingerprint/version and receipt title/origin hash check. Changed and no-op title receipts supported; current live title need not equal older receipt. Missing/mismatched evidence never clears. Shared private-board-routes ownership also maps worker03 node-quota error class to existing HTTP 402, no other HTTP changes.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-title-recovery.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-title-recovery.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-title-recovery.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-title-recovery.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-native-title-recovery.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
