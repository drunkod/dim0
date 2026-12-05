# Wave 84 / 01-immutable-multi-folder-validator
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 2087d458ff00547d5b1f9f43941525e8b97fc844.
Specification: docs/migration/wave84/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave83/acceptance.md ; prior board-adoption and offline-markdown tests.
Generalize fixed-parent ordinary-note tails across any number of immutable root folders. Keep single-folder/single-child path exact; for two folders and one child with a parent difference from initial or previous, delegate only to the old parent-only move validator. No new structural moves, links, groups, sheet pages, assets, IDs or non-body fields. All rows and parent relationships checked, all folder versions stay 1. Existing wire cap remains. No server writer or permissions change.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/bin/mkdir -p output/docs/migration/wave84
/bin/cp expected/docs/migration/wave84/contract.md output/docs/migration/wave84/contract.md
/usr/bin/cmp expected/docs/migration/wave84/contract.md output/docs/migration/wave84/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave84/contract.md
