# Wave 55 05-denial-correlation
Issue: https://github.com/drunkod/dim0/issues/31
Pinned baseline: https://github.com/drunkod/dim0/tree/ea25d9246a8b974e9842b752ff5875ccc4d137ab
Prior acceptance: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/docs/migration/wave54/acceptance.md
Add a server-minted request ID header on the exact private MCP route; for completed HTTP 401/403 responses emit only requestId, constant route, normalized method and status. No caller-supplied ID, tokens, claims, content or query strings. Preserve all authorization logic and challenge headers. Extend the Wave55 run after the #117 proof: revoke a previously authorized writer via Settings, attempt a real MCP patch, match exact header to the sanitized server log and prove independent record unchanged. Retain only validated denial fields from stdout, never raw logs. Reference https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/integrations/patchboard/apps/web/test/native-connected-apps-proof.mjs and live-grant-callback-proof.mjs. Call the independent PDF gate authored in packet 06.
The complete replacement files are authored by the architect. Execute only the following literal commands and stop. No independent editing, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-mcp.ts output/integrations/patchboard/apps/server/src/private-mcp.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-mcp.ts
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
