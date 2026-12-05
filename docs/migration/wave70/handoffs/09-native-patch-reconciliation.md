# Wave 70 09-native-patch-reconciliation
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/c8223e22c01c294532201427d327a9b3e0e37089
Prior acceptance https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Reuse exact receipt/event correlation fields from grant-write-drain.ts L309-L342 and canvasPatchOperationIdentity. Worker07 passes the verified lease into the native route and binds before dispatch. Server-only recovery requires exact durable deletion fence, account mapping, worker instance identity and independently established terminated worker, with active local callback always refusing. Exact Jazz receipt/event pair authorizes lease removal only; mismatches, missing evidence and other subjects remain blocked. Child process fixture commits one patch, simulates lost response, exits; parent opens stores and proves one exact settlement, replay, mismatch, missing receipt and cleanup still blocked. No actual account deletion or settings changes.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-patch-recovery.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-patch-recovery.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-native-patch-recovery.ts output/integrations/patchboard/apps/server/src/account-adapters/account-native-patch-recovery.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-native-patch-recovery.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-native-patch-recovery.test.mjs output/integrations/patchboard/apps/server/test/account-native-patch-recovery.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-native-patch-recovery.test.mjs output/integrations/patchboard/apps/server/test/account-native-patch-recovery.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-native-patch-recovery.test.mjs
