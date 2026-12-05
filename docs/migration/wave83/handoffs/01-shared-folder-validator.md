# Wave 83 / 01-shared-folder-validator
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
Exact shared validation change only: admit one immutable root folder plus 2..499 ordinary existing children, zero unchanged folder and legacy one-child/two-folder move preserved. All three arrays max 500, duplicate IDs and all per-row equality/version/body checks unchanged; maps avoid quadratic identity lookup. Existing serialized 2 MiB caps remain at capture and server wire preparation, not applied to internal storageId-enriched rows. No changes to permissions, schema, receipt or server write semantics.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/bin/mkdir -p output/docs/migration/wave83
/bin/cp expected/docs/migration/wave83/contract.md output/docs/migration/wave83/contract.md
/usr/bin/cmp expected/docs/migration/wave83/contract.md output/docs/migration/wave83/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave83/contract.md
