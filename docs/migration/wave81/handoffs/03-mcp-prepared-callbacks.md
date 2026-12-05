# Wave 81 / 03-mcp-prepared-callbacks
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/57, https://github.com/drunkod/dim0/issues/134
Pinned local baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4.
Specification: docs/migration/wave81/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave80/contract.md ; docs/migration/wave80/acceptance.md.
Move only the two actual registration blocks into internal callback factories, preserving exact schemas/description/annotation, order and callback checks, original output/failure mapping and lease operation name. Add optional third prepared hook only at final validated transactional entity write; no role or CAS alteration; best effort, no telemetry from native REST. Only exact domain return after wait becomes committed. Pass optional process tracker through existing handlePrivateMcp/executePrivateMcp. No changes to admission or settlement.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-mcp.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-mcp-canvas-writes.ts output/integrations/patchboard/apps/server/src/private-mcp-canvas-writes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-mcp-canvas-writes.ts output/integrations/patchboard/apps/server/src/private-mcp-canvas-writes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-mcp-canvas-writes.ts
