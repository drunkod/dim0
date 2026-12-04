# Wave 63 06-topic-real-store-regression
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/325a37af8464c600424d5b2e5431743252b4877b
Wave62 specification and proof https://github.com/drunkod/dim0/blob/325a37af/docs/migration/wave62/acceptance.md
Preserve Wave62 tests, extend direct policies and initial version check. Add two real Jazz SQLite tests: exact Wave62 compiled fixture persisted then migrate current schema, first mutation freezes v1 digest, exact create/edit replay after restart; fresh records verify stale version and request conflict leave rows/receipts unchanged, foreign ID and injected account denied, deletion tombstone, late create/edit/delete replay across restart, no resurrection, exact same UID/command namespace separate for B. Test prior fixture path matches worker 1. Use semantic error codes, never version-specific text.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/topic-subscription-mutations.test.mjs output/integrations/patchboard/apps/server/test/topic-subscription-mutations.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/topic-subscription-mutations.test.mjs output/integrations/patchboard/apps/server/test/topic-subscription-mutations.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/topic-subscription-mutations.test.mjs
