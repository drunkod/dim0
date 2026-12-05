# Wave 83 / 04-real-jazz-many-child-replay
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
Real disposable Jazz SQLite test (five children). Use current adopt and reconcile methods unchanged. Assert both edited children exactly one version increment, rest folder/siblings unchanged; exact original receipt replay after reopen; unauthorized outsider denied, no new memberships. Validate actual server snapshot 500 count/2MiB caps. New test registered by packet 5.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/wave83-adoption-replay.test.mjs output/integrations/patchboard/apps/server/test/wave83-adoption-replay.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/wave83-adoption-replay.test.mjs output/integrations/patchboard/apps/server/test/wave83-adoption-replay.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/wave83-adoption-replay.test.mjs
