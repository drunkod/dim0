# Wave66 08-tracker-and-browser-acceptance
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82734030134b550c30416d9dab91840417
Prior acceptance https://github.com/drunkod/dim0/blob/9114fe82/docs/migration/wave65/acceptance.md
Wave51 shared answer action example https://github.com/drunkod/dim0/blob/9114fe82/integrations/patchboard/apps/web/test/helpers/wave51-response-actions-proof.mjs
Real Jazz tests cover first enrichment topic v2, one-field CAS, exact replay and stale denial, prior ready issue snapshot unchanged, original create replay unchanged, another account isolated, issue deletion/restart and next generation uses saved tracker, original title edit preserves tracker; upgrade fallback for a Wave65-shaped issue. One actual browser journey uses real HTTP controlled generation and scripted model only: automatic first generation, cancel tracker edit, concurrent stale field and retained draft, explicit rebase, edit keywords and sources, next generation exact input, old article unchanged, clipboard exact, cancel and unavailable map no write, save exact no inference, mapify one plan and 2 nodes/1 link, independent Viewer MCP and fresh same-account disposable passkey login verifies tracker/article/note/map, unrelated board unchanged. Register one CI job; preserve Wave65 fixture with configured tracker echoed.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/topic-tracker.test.mjs output/integrations/patchboard/apps/server/test/topic-tracker.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/topic-tracker.test.mjs output/integrations/patchboard/apps/server/test/topic-tracker.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/topic-tracker.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave66-newsletter-actions-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave65-newsletter-proof.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/.github/workflows
/bin/cp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/cmp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/shasum -a 256 output/.github/workflows/patchboard-jazz.yml
