# Wave 83 / 12-browser-url-syntax
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
Correct the overescaped regex delimiter from the architect-authored browser helper. Exact same /local/ route check, no changed test semantics.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave83-four-child-adoption-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave83-four-child-adoption-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave83-four-child-adoption-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave83-four-child-adoption-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave83-four-child-adoption-proof.mjs
