# Wave65 corrective printing press — browser exact retry
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior lost response pattern https://github.com/drunkod/dim0/blob/b4ecd5ad/integrations/patchboard/apps/web/test/helpers/thread-retry-proof.mjs
The real Helium journey reached lost-response replay; Playwright reported Route is already handled at fulfill of the second intercepted request. Intercept exactly once to perform real fetch, record committed response, abort; observe the real un-intercepted second response via waitForResponse and retain all exact payload, status, receipt and provider count assertions. No implementation change. All code architect-authored. Copy the complete supplied file exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs
