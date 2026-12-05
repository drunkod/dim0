# Wave 88 / 04-manual-move-helium-journey
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 444fec222eae0f39049f3e088f558d09d8be4c61.
Specification: docs/migration/wave88/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave87/acceptance.md ; prior board-adoption and offline-markdown tests.
Derived from actual Wave87 browser adoption. Replace the test-only parent mutation with genuine selected Sheet/right-click menu/dialog/cancel/confirm. Assert cancel exact oplog/journal unchanged, only one parent-only node.update after confirmation, two local layers, existing exact initial/tail receipt loss and cold restarts, actual canonical sibling equality and one board. IDB reads only, no test-injected move or grant.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs
