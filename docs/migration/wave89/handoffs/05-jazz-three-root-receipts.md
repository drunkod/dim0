# Wave 89 / 05-jazz-three-root-receipts
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 298b237ce204dc26bb9f5a39f037e5895b69957c.
Specification: docs/migration/wave89/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave88/acceptance.md ; prior board-adoption and offline-markdown tests.
Append four actual isolated Jazz transaction cases to existing required test file; original two-folder cases intact. Move to one root with third present, onward to third then back. Compare all unrelated canonical rows/revision/receipt sets, stale untouched folder, destination folder, untouched sibling; exact reopen receipt, no partial writes. No change to production transaction or required suite selection.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs output/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs output/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/wave87-adoption-sibling-move.test.mjs
