# Wave 85 / 01-immutable-nested-folder-validator
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 3bc257251acd6d927c939cc3df51ceda84e90830.
Specification: docs/migration/wave85/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave84/acceptance.md ; prior board-adoption and offline-markdown tests.
Extend only the shared fixed-parent forest validator. Use the existing shared JSON limits (maxDepth 2, maxFoldersPerLayer 10), DFS with visiting/depth caches over the immutable initial folder graph, exact IDs, folder parent must resolve to folder, no cycle, all baseline and desired folders equal initial modulo version and canonical baseline version 1. Children retain original parent and only body can change. Preserve legacy single-root child and two-root parent-only move; do not delegate nested movement. Existing count/byte limits remain; no writer or schema change.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/bin/mkdir -p output/docs/migration/wave85
/bin/cp expected/docs/migration/wave85/contract.md output/docs/migration/wave85/contract.md
/usr/bin/cmp expected/docs/migration/wave85/contract.md output/docs/migration/wave85/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave85/contract.md
