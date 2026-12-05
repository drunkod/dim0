# Wave 70 05-last-document-slot
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/c8223e22c01c294532201427d327a9b3e0e37089
Prior acceptance https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Two distinct verified actors on one board, seed 2 Free documents and race two commands. One success; loser has no document/text/receipt; exact retry remains denied after restart. Preserve existing required integration tests and append Wave70 tests.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/document-quota-last-slot.test.mjs output/integrations/patchboard/apps/server/test/document-quota-last-slot.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/document-quota-last-slot.test.mjs output/integrations/patchboard/apps/server/test/document-quota-last-slot.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/document-quota-last-slot.test.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
