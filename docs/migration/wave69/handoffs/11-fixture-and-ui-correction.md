# Wave69 11-fixture-and-ui-correction
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Actual first server run 14/16; direct WriteResult.wait requires explicit global tier. The SDK's Node client reports that it needs a bearer to establish a signed-in session. Use fresh synthetic fixture-only per-host token and exact authorization, never real credentials. Preserve all original assertions. Add a focused checkout API test and localized document-cap error.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/document-quota.test.mjs output/integrations/patchboard/apps/server/test/document-quota.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/document-quota.test.mjs output/integrations/patchboard/apps/server/test/document-quota.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/document-quota.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs output/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs output/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-deletion-global-drain.test.mjs
/bin/mkdir -p output/webui/src/features/board/harness/chrome
/bin/cp expected/webui/src/features/board/harness/chrome/document-upload-dialog.tsx output/webui/src/features/board/harness/chrome/document-upload-dialog.tsx
/usr/bin/cmp expected/webui/src/features/board/harness/chrome/document-upload-dialog.tsx output/webui/src/features/board/harness/chrome/document-upload-dialog.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/chrome/document-upload-dialog.tsx
/bin/mkdir -p output/webui/src/features/user-settings/api
/bin/cp expected/webui/src/features/user-settings/api/jazz-billing.test.tsx output/webui/src/features/user-settings/api/jazz-billing.test.tsx
/usr/bin/cmp expected/webui/src/features/user-settings/api/jazz-billing.test.tsx output/webui/src/features/user-settings/api/jazz-billing.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/api/jazz-billing.test.tsx
