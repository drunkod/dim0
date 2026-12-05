# Wave 71 03-transactional-creation
Issue https://github.com/drunkod/dim0/issues/130
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline 8f166fcf7def8a54b53fd064f7f3dc15d6155ea8; docs/migration/wave70/acceptance.md. Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Use existing shared createCanvasEntity (native and MCP semantic/raw creation), same transaction after authorization and duplicate-ID rejection. Generic style transition into a capped type allocates once; same-type edits do not. Initial adoption count checks before board insert, exact receipt replay unchanged. Ordinary-only diagram/Sheet and restricted reconciliation paths cannot introduce these types. Existing generic duplicate IDs still conflict rather than inventing replay semantics. Map known MCP quota errors and settle confirmed denial; native HTTP mapping owned by 08 alongside title binding.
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
