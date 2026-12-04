# Wave53 visibility-owner-cas-and-route-wiring
Issue https://github.com/drunkod/dim0/issues/133
Pinned parent e40f6f1c71776654aa847c514f3e3a3d82390e5e
Wave52 parent c970d93ba182601bd00494f6e52b3804f18197dc
References:
https://github.com/drunkod/dim0/blob/1bf00bae/backend/topix/api/router/boards.py
https://github.com/drunkod/dim0/blob/1bf00bae/backend/topix/api/utils/security.py
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/integrations/patchboard/apps/server/src/private-board-routes.ts
https://github.com/drunkod/dim0/blob/c970d93ba182601bd00494f6e52b3804f18197dc/docs/migration/wave52/133-visibility-contract.md

Schema packet 3 adds private defaults and version. Owner-only visibility GET/PATCH native route validates same-origin, strict enum/version, CAS in Jazz, no receipt claimed for PATCH; read current version before retry. Native canvas snapshot and native context only can admit signed-in nonmember if explicitly public; authorization + projection transaction atomic. No MCP, SSE, membership, document, asset, typed-data or Jazz direct permission change. Shared private-board-routes also owns packet3 attach schema wiring to avoid overlap. Existing native context shape unchanged. Issue #133 says no active original control; no new cosmetic toggle.

STRICT PRINTING PRESS. Architect authored complete final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
integrations/patchboard/apps/server/src/board-visibility.ts ebbb44a1f64192fd7750ea228b7d7702971927c1df846697d0fdfbf7966b1a5d
integrations/patchboard/apps/server/src/private-board-routes.ts b152de77abbdcad13d61d7a5cc9929b806c88aa7f5f0776df1308ca94afde7d1

/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/board-visibility.ts" "output/integrations/patchboard/apps/server/src/board-visibility.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/board-visibility.ts" "output/integrations/patchboard/apps/server/src/board-visibility.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/board-visibility.ts"
/bin/mkdir -p "output/integrations/patchboard/apps/server/src"
/bin/cp "expected/integrations/patchboard/apps/server/src/private-board-routes.ts" "output/integrations/patchboard/apps/server/src/private-board-routes.ts"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/src/private-board-routes.ts" "output/integrations/patchboard/apps/server/src/private-board-routes.ts"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/src/private-board-routes.ts"
