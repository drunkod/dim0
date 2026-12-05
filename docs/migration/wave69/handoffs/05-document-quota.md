# Wave69 05-document-quota
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Original https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/board/lib/board-limit.ts#L69-L99: Free 3, Basic 10, Plus 25, OSS unlimited. Apply to verified initiating account and entire board. One board version serializes distinct actors. Existing replacements/replays bypass new-document cap, adoption checks all docs before insert. Client preflight uses same limit and verified identity; server is authoritative. Local unsynced work remains possible; adoption enforces cap. Worker 07 maps HTTP error.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts output/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts output/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/document-plan-limit.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/jazz-document-quota.ts output/integrations/patchboard/apps/server/src/jazz-document-quota.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/jazz-document-quota.ts output/integrations/patchboard/apps/server/src/jazz-document-quota.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/jazz-document-quota.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/document-quota.test.mjs output/integrations/patchboard/apps/server/test/document-quota.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/document-quota.test.mjs output/integrations/patchboard/apps/server/test/document-quota.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/document-quota.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/canvas-document.ts output/integrations/patchboard/apps/server/src/canvas-document.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/canvas-document.ts output/integrations/patchboard/apps/server/src/canvas-document.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/canvas-document.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/board-adoption.ts output/integrations/patchboard/apps/server/src/board-adoption.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/board-adoption.ts output/integrations/patchboard/apps/server/src/board-adoption.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/board-adoption.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-mcp.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/grant-write-drain.ts output/integrations/patchboard/apps/server/src/account-adapters/grant-write-drain.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/grant-write-drain.ts output/integrations/patchboard/apps/server/src/account-adapters/grant-write-drain.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/grant-write-drain.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/ingest-jazz-document.ts output/webui/src/features/agent/jazz/ingest-jazz-document.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/ingest-jazz-document.ts output/webui/src/features/agent/jazz/ingest-jazz-document.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/ingest-jazz-document.ts
/bin/mkdir -p output/webui/src/features/board/harness/chrome
/bin/cp expected/webui/src/features/board/harness/chrome/document-upload-dialog.tsx output/webui/src/features/board/harness/chrome/document-upload-dialog.tsx
/usr/bin/cmp expected/webui/src/features/board/harness/chrome/document-upload-dialog.tsx output/webui/src/features/board/harness/chrome/document-upload-dialog.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/chrome/document-upload-dialog.tsx
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-canvas-api.ts output/webui/src/features/board/jazz/jazz-canvas-api.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-canvas-api.ts output/webui/src/features/board/jazz/jazz-canvas-api.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-canvas-api.ts
