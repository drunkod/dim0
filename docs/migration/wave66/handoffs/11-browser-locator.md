# Wave66 fixture locator qualification
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82
The architect already verified source and issue. No network or upstream verification is required. First actual Helium run reached the tracker info editor; strict locator matched both named section and actual description textarea. Replace all three occurrences with getByRole textbox name Description exact, preserve every assertion and all production code. Copy only this exact complete file; no design, edits, builds, tests, commits or pushes.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
