# Wave 87 / 04-real-jazz-sibling-move-transaction
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Use actual existing adoption and reconcile domain methods, two root folders and two immutable siblings. Compare full rows, original receipt/revision sets, stale siblings on either side zero partial writes, one moved version, exact reopen/retry and subsequent same-child move back. No new member or grant. Add all three new cases to required suite.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs output/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs output/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
