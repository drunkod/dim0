# Wave52 corrective packet: exact optional props and final admission fence
Issue https://github.com/drunkod/dim0/issues/131
Base https://github.com/drunkod/dim0/commit/73b323ab
Server tsc reports TS2379 at both transport call sites due to exactOptionalPropertyTypes; omit absent incidentLink with a conditional spread, preserve present value. Recheck existing write lease after final cleanup query before leaving transaction callback. No new behavior elsewhere. Exact authored files follow; do not reason about or alter them. Copy and compare only; no tests/builds/commits/pushes.

13116cc512d03c54cc0e2489b5b5df59b52654022b2d08795357e85dd8fabba6 integrations/patchboard/apps/server/src/private-board-routes.ts
3f9675b91d5777ba015cf665cfddcf79f7e6f93c0407d9e380e065d270dd7756 integrations/patchboard/apps/server/src/private-mcp.ts
1c36cc4e7d760074f52b28877de03a5d734473a128afbeb10cb162ec65886cb5 integrations/patchboard/apps/server/src/canvas-entity-service.ts

/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/private-board-routes.ts" "output/integrations/patchboard/apps/server/src/private-board-routes.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/private-board-routes.ts" "output/integrations/patchboard/apps/server/src/private-board-routes.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/private-board-routes.ts"

/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/private-mcp.ts" "output/integrations/patchboard/apps/server/src/private-mcp.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/private-mcp.ts" "output/integrations/patchboard/apps/server/src/private-mcp.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/private-mcp.ts"

/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts" "output/integrations/patchboard/apps/server/src/canvas-entity-service.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts" "output/integrations/patchboard/apps/server/src/canvas-entity-service.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/canvas-entity-service.ts"
