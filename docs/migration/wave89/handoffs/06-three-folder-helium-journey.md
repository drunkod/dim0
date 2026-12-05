# Wave 89 / 06-three-folder-helium-journey
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 298b237ce204dc26bb9f5a39f037e5895b69957c.
Specification: docs/migration/wave89/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave88/acceptance.md ; prior board-adoption and offline-markdown tests.
Derive from passing Wave88 journey. Actually draw three folders and four Sheets, compare eligible full IDs in native selector, choose B and cancel, choose C explicitly and commit one op; all seven IDs, all layers, exact receipt replay and two restarts. Adapt old two-folder fixture assertion to the preselected accessible selector, retain all other checks.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave89-multi-root-move-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave89-multi-root-move-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave89-multi-root-move-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave89-multi-root-move-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave89-multi-root-move-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave88-manual-move-adoption-proof.mjs
