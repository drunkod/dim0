# Wave 52 linked-note-revision-transaction
Issue https://github.com/drunkod/dim0/issues/131
Pinned base https://github.com/drunkod/dim0/commit/73b323ab152663b9cb5259f3bc95a7cccd117b7d
References:
https://github.com/drunkod/dim0/blob/1bf00bae/backend/topix/store/graph.py
https://github.com/drunkod/dim0/blob/1bf00bae/backend/topix/api/router/boards.py
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/server/src/canvas-note-revisions.ts
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/server/src/canvas-entity-service.ts
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/server/src/canvas-sheet-subtree.ts
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs

Original GraphStore.delete_node leaves links and restore_latest_note_revision pops one note snapshot. Jazz prohibits dangling links. Restore valid reference behavior for exactly one ordinary ungrouped root note connected to one ordinary ungrouped root peer. Explicit incident_link ID/version approval required; verify complete incident set and both current records, record private tagged snapshot of note+link/peer fingerprints, hide connector and note in the SAME Jazz serializable transaction. Preserve default ENTITY_HAS_LINKS, no new tools/rows/schema, no native UI redesign, explicit existing consent dialog shows both IDs/versions. Retained connector row is tombstone; generic recreate cannot reuse its ID. Restore validates exact note/link tombstones, surviving peer ID/version/writer/digest and same root scope BEFORE writes; atomically restore original IDs with version+1 from tombstones and current actor. Existing note receipt provides same response on exact replay while note unchanged; no repeated connector mutation. If endpoint edited/moved/deleted reject 409, zero partial writes. Root single-connector only; no multi-link/group/nested/runtime restoration. Recreating the note without revision restore abandons linked history; hidden connector ID stays reserved (no stale resurrection). No new deletion retry guarantee. MCP keeps existing write lease and checks admission before submission.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
integrations/patchboard/apps/server/src/canvas-note-revisions.ts 9aa1ea99cb6a6d7692ea872bfb49c1ae447fa33a727563500b89ef31134b0a83
integrations/patchboard/apps/server/src/canvas-entity-service.ts 30ee520403e59ccaf4cb3472261e3fa79979e58f8d6602403e4f7f5b1d304332
integrations/patchboard/apps/server/src/private-board-routes.ts 4ef57a146a3dc84d07259687f67c22037423c35f5518a2c070423704c5df4e47
integrations/patchboard/apps/server/src/private-mcp.ts 039384a875d6c7ac93989b29722ec0c8acfc552b366e780df2d0f21ba5aea6c1
webui/src/features/agent/jazz/board-tools.ts 908eda69ce49c51bd7b0a2d8be263e42e089704a2ec65d790ed8572759bb0945
webui/src/features/board/jazz/jazz-canvas-api.ts 0c853bd0dc08ae7863322a74db940b91fd470835d8f4e527e82f841fcf0c9dca
webui/src/features/agent/components/chat/tool-confirm-dialog.tsx 06492071025cf232fa799e26b5e2fb3462e13e84202b1f29f3cbf1ad18d0e670

/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/canvas-note-revisions.ts" "output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/canvas-note-revisions.ts" "output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/canvas-note-revisions.ts"
/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts" "output/integrations/patchboard/apps/server/src/canvas-entity-service.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts" "output/integrations/patchboard/apps/server/src/canvas-entity-service.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/canvas-entity-service.ts"
/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/private-board-routes.ts" "output/integrations/patchboard/apps/server/src/private-board-routes.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/private-board-routes.ts" "output/integrations/patchboard/apps/server/src/private-board-routes.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/private-board-routes.ts"
/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/private-mcp.ts" "output/integrations/patchboard/apps/server/src/private-mcp.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/private-mcp.ts" "output/integrations/patchboard/apps/server/src/private-mcp.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/private-mcp.ts"
/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/board-tools.ts" "output/webui/src/features/agent/jazz/board-tools.ts"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/board-tools.ts" "output/webui/src/features/agent/jazz/board-tools.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/board-tools.ts"
/bin/mkdir -p "output/webui/src/features/board/jazz"
/bin/cp "expected/webui/src/features/board/jazz/jazz-canvas-api.ts" "output/webui/src/features/board/jazz/jazz-canvas-api.ts"
/usr/bin/cmp "expected/webui/src/features/board/jazz/jazz-canvas-api.ts" "output/webui/src/features/board/jazz/jazz-canvas-api.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/board/jazz/jazz-canvas-api.ts"
/bin/mkdir -p "output/webui/src/features/agent/components/chat"
/bin/cp "expected/webui/src/features/agent/components/chat/tool-confirm-dialog.tsx" "output/webui/src/features/agent/components/chat/tool-confirm-dialog.tsx"
/usr/bin/cmp "expected/webui/src/features/agent/components/chat/tool-confirm-dialog.tsx" "output/webui/src/features/agent/components/chat/tool-confirm-dialog.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/components/chat/tool-confirm-dialog.tsx"
