# Wave 55 04-helium-proof-and-ci
Issue: https://github.com/drunkod/dim0/issues/117
Pinned baseline: https://github.com/drunkod/dim0/tree/ea25d9246a8b974e9842b752ff5875ccc4d137ab
Prior browser: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs
Shared tools: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/webui/src/features/agent/jazz/board-tools.ts
Use actual disposable Jazz owner/editor/viewer memberships, explicit native attachment, scripted model read then versioned edit, independent OAuth/MCP reader, Viewer read-only tool inventory, separate-tab detach during held inference, and unchanged unrelated board. Assert exactly one HTTP patch request and no delayed second patch. Update only the old Wave51 attached-tool inventory assertion to reflect the new feature; keep all old plain/detached/fetch/account assertions. Register a separate hosted browser journey without removing any prior gate.
The complete replacement files are authored by the architect. Execute only the following literal commands and stop. No independent editing, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave55-global-edit-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/.github/workflows
/bin/cp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/cmp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/shasum -a 256 output/.github/workflows/patchboard-jazz.yml
