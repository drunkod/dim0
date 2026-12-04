# Wave 61 02-folder-restoration
Issue https://github.com/drunkod/dim0/issues/131
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
Use tagged empty-folder-deletion-v1 snapshot in existing private revision table. Root, no group, no sheet parent, no asset URL, safe version; explicit deletion only. Check canonical references and sidecars in same transaction at capture and restore; exact tombstone digest/writer/version fence, validate existing placement/capacity, same ID and atomic existing receipt. Preserve ordinary/grouped/linked paths and current access and CAS. Accurately describe new scope in both adapters. No schema or permission change.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/canvas-note-revisions.ts output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/canvas-note-revisions.ts output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-mcp.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/board-tools.ts output/webui/src/features/agent/jazz/board-tools.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/board-tools.ts output/webui/src/features/agent/jazz/board-tools.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/board-tools.ts
