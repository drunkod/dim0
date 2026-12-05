# Wave 87 / 01-sibling-safe-parent-validator
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Extend only the exact two-root-folder structural validator, admit ordinary immutable siblings, validate all three snapshots and affected child count; preserve legacy single-child allowUnchanged and fixed-parent text branch, retain 500/2MiB and all payload/folder/version bounds.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/bin/mkdir -p output/docs/migration/wave87
/bin/cp expected/docs/migration/wave87/contract.md output/docs/migration/wave87/contract.md
/usr/bin/cmp expected/docs/migration/wave87/contract.md output/docs/migration/wave87/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave87/contract.md
