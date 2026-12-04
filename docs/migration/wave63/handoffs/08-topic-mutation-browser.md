# Wave 63 08-topic-mutation-browser
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/325a37af8464c600424d5b2e5431743252b4877b
Wave62 specification and proof https://github.com/drunkod/dim0/blob/325a37af/docs/migration/wave62/acceptance.md
Use real account A/B from installed Helium runner. Both create identical client ID with different content. Cancel context-menu delete and edit; no write. Concurrent real v1->v2 write while edit dialog remains open, stale save denies and preserves remote result. Reopen, edit title+description atomically v2->v3; deliberate lost response after actual commit; exact retry, reload and sidebar updated. Delayed original create replay cannot rollback. Cancel/confirm deletion v3->v4, actual command replay, delayed create replay cannot resurrect, list and old detail on reload, B same-ID row/description untouched and wrong expected account denied. Preserve Wave62 journey and register independent hosted test. No mock storage/auth/provider.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/topic-mutation-proof.mjs output/integrations/patchboard/apps/web/test/helpers/topic-mutation-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/topic-mutation-proof.mjs output/integrations/patchboard/apps/web/test/helpers/topic-mutation-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/topic-mutation-proof.mjs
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
