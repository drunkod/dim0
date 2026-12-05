# Wave 84 / 04-real-jazz-multi-folder-transactions
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 2087d458ff00547d5b1f9f43941525e8b97fc844.
Specification: docs/migration/wave84/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave83/acceptance.md ; prior board-adoption and offline-markdown tests.
Real disposable Jazz SQLite store, two populated folders plus an empty sibling. Four child notes, first and last edited, exact versions and parents, all folders and siblings unchanged, exact receipt after reopen, outsider denied. Stale second-folder child causes no partial writes or receipt/revision changes. Verify actual wire snapshot bounds with 3 folders, register new test file in required command.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/wave84-adoption-multi-folder.test.mjs output/integrations/patchboard/apps/server/test/wave84-adoption-multi-folder.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/wave84-adoption-multi-folder.test.mjs output/integrations/patchboard/apps/server/test/wave84-adoption-multi-folder.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/wave84-adoption-multi-folder.test.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
