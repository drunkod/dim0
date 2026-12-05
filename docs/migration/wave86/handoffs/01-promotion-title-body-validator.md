# Wave 86 / 01-promotion-title-body-validator
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
Extend only the shared fixed-parent ordinary child validation; strip label.markdown and content.markdown, not other metadata; validate structured label and 2000-char changed-title bound, preserve old plain absence, parent-only move helper untouched. Same folder quotas, snapshot limits and body checks.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/bin/mkdir -p output/docs/migration/wave86
/bin/cp expected/docs/migration/wave86/contract.md output/docs/migration/wave86/contract.md
/usr/bin/cmp expected/docs/migration/wave86/contract.md output/docs/migration/wave86/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave86/contract.md
