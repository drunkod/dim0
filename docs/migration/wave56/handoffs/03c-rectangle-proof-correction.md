# Wave 56 worker 03 rectangle locator correction
Issue: https://github.com/drunkod/dim0/issues/117
The disposable editor screenshot confirms the committed body is rendered in a rectangle with no title button. The prior passive-note title locator is inappropriate for this style. Keep native ProseMirror body visibility before/after reload and exact canonical record comparison, explicitly verify label in that record. Reference existing native-assistant-proof.mjs line 164. No production changes. Copy exactly; no builds/tests/commits/pushes.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave56-global-search-proof.mjs
