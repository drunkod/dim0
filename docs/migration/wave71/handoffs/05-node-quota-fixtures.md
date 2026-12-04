# Wave 71 05-node-quota-fixtures
Issue https://github.com/drunkod/dim0/issues/130
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline 8f166fcf7def8a54b53fd064f7f3dc15d6155ea8; docs/migration/wave70/acceptance.md. Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Use disposable Jazz stores and synthetic plan snapshots only. Preseed historical counts in one transaction per tier; real shared typed and generic creation exercises each exact boundary, nesting, separate mini-app cap, generic style transition, viewer denial, same-type replacement and patch replay, deletion frees a slot, adoption rejection/replay and restart. Generic duplicate-ID conflict retains original semantics; final-slot races cover distinct actors separately. Register new tests without removing any existing gate.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/node-quota.test.mjs output/integrations/patchboard/apps/server/test/node-quota.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/node-quota.test.mjs output/integrations/patchboard/apps/server/test/node-quota.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/node-quota.test.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
