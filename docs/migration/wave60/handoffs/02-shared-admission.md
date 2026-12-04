# Wave 60 02-shared-admission
Issue https://github.com/drunkod/dim0/issues/112
Pinned source https://github.com/drunkod/dim0/tree/0131804d3c3aab843368e4ac185a0e6d9eaa56a5
Own shared validator only. For one root folder with zero/two/three existing children use exact ID counts and immutable folder v1; all child IDs/parents/body-only/asset/geometry checks remain. Empty folder returns [] only after complete immutable validation; allow sequence-only acknowledgement with unchanged canonical folder. Preserve singular validator and two-folder move. Prior fixture https://github.com/drunkod/dim0/blob/0131804d/docs/migration/wave59/handoffs/05-adoption-next-boundary-review.md .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
