# Wave 56 worker 03 correction
Issue: https://github.com/drunkod/dim0/issues/117
The first browser run reached reload after all search/edit/viewer/private trace assertions but a pre-navigation response body was discarded by Playwright CDP. Use the same native title and ProseMirror body checks as passive-note-proof.mjs, wait for visible content before and after reload, then explicitly read the fresh Jazz snapshot from the reloaded page. Preserve all earlier assertions. No production changes. Copy exactly; no builds/tests/commits/pushes.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs
