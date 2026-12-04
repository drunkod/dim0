# Wave66 committed version qualification
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82
Architect has verified source and issue. No network or upstream verification is required. Second real Helium journey reached deliberate 409, retained draft, explicitly selected latest version and submitted save. The text locator passed during transient draft/editor paint while authoritative version was still 3 rather than 4. Require canonical polling for exact committed versions 4, 5, 6 plus enabled per-field edit control before next operation. No assertion weakened; no production change. Copy only exact complete file; no design, edits, builds, tests, commits or pushes.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
