# Wave 73 / 02-contract-copy
Issue: https://github.com/drunkod/dim0/issues/131
Prior root-folder contract: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md
Local baseline a472015fc8b2c21f5e9bce05aa1b5ab14424322e.
Expose the identical bounded restoration description in existing tool contracts; no new API, fields, grants, or UI. Keep service call and behavior unchanged.
All source bytes are architect-authored. Copy only the listed files to output. Do not design, edit, build, test, commit, push or access external services. Stop on any mismatch. Run only these commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-mcp.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/board-tools.ts output/webui/src/features/agent/jazz/board-tools.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/board-tools.ts output/webui/src/features/agent/jazz/board-tools.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/board-tools.ts
