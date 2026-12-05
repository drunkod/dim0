# Wave 85 / 04-nested-jazz-transaction-tests
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 3bc257251acd6d927c939cc3df51ceda84e90830.
Specification: docs/migration/wave85/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave84/acceptance.md ; prior board-adoption and offline-markdown tests.
Real disposable SQLite Jazz fixture outer plus inner and empty nested sibling, original parents, child versions 2/1/1/2, folders 1/1/1, exact receipt reopening; denied outsider and stale inner note/folder reject all changes and receipts/revisions. Actual wire boundaries. Add new tests to required suite; no production server change.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/wave85-adoption-nested-hierarchy.test.mjs output/integrations/patchboard/apps/server/test/wave85-adoption-nested-hierarchy.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/wave85-adoption-nested-hierarchy.test.mjs output/integrations/patchboard/apps/server/test/wave85-adoption-nested-hierarchy.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/wave85-adoption-nested-hierarchy.test.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
