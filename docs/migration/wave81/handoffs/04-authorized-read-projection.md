# Wave 81 / 04-authorized-read-projection
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/134
Pinned local baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4.
Specification: docs/migration/wave81/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave80/contract.md ; docs/migration/wave80/acceptance.md.
Inject one optional local tracker in existing private-demo composition; no setting/env files edited. Exact GET status branch only when injected, existing protected native account request, strict expected identity, direct live canvasBoardRole, same-origin, query validation, existing no-store and sanitized errors. Off retains existing route fallback. No new authorization, no bearer/public-read shortcut, no changes to other paths.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-demo.ts output/integrations/patchboard/apps/server/src/private-demo.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-demo.ts output/integrations/patchboard/apps/server/src/private-demo.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-demo.ts
