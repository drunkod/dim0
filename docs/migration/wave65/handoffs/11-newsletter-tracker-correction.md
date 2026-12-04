# Wave65 corrective printing press — tracker
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior receipt pattern https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave63/acceptance.md
Jazz runtime rejects null for required JSON tracker column. Empty nonready tracker is {} (ready tracker remains strict schema). Exact tests expect {} for deleted/failed rows. Race the deferred provider-start test against rejected generation so assertion failures cannot hang the runner. No schema change. All code is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/newsletters.ts output/integrations/patchboard/apps/server/src/newsletters.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/newsletters.ts output/integrations/patchboard/apps/server/src/newsletters.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/newsletters.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/newsletters.test.mjs output/integrations/patchboard/apps/server/test/newsletters.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/newsletters.test.mjs output/integrations/patchboard/apps/server/test/newsletters.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/newsletters.test.mjs
