# Wave 51 caption-review-and-focused-runner
Issue https://github.com/drunkod/dim0/issues/49
Pinned base https://github.com/drunkod/dim0/commit/5890fca94259348511c9dbd236847985a7d9499a
References:
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/docs/migration/wave46/49-caption-review.md
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/integrations/patchboard/package.json
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/.github/workflows/patchboard-jazz.yml

Prepare exact caption review from existing pinned artifacts; no new layout or sign-off. Wire one shared build with independent new global, response actions, ordinary paint journeys. Fresh isolated boards/accounts for actions and overview even if global session test fails. Add one hosted CI include; preserve every existing check.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs c09fd49d8a7cce8e4896dec1e060d37b3267205ce71fe1fc7dea06a6631cbf01
integrations/patchboard/package.json 9447cbd98eeed8717c3bdd094112cedabffb28cf2b1e573dd055ca4158dd017c
.github/workflows/patchboard-jazz.yml 3d687c6b64c126acfafb47fa32eccbbd952a7c90a6308f152a3882896a5f1f98
docs/migration/wave51/49-caption-designer-decision.md 52eb2a8dae0686e1a0971328e25ce4135ca2e06c5ad3eb2554a783ffa2f094ad

/bin/mkdir -p "output/integrations/patchboard/apps/web/test"
/bin/cp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/bin/mkdir -p "output/integrations/patchboard"
/bin/cp "expected/integrations/patchboard/package.json" "output/integrations/patchboard/package.json"
/usr/bin/cmp "expected/integrations/patchboard/package.json" "output/integrations/patchboard/package.json"
/usr/bin/shasum -a 256 "output/integrations/patchboard/package.json"
/bin/mkdir -p "output/.github/workflows"
/bin/cp "expected/.github/workflows/patchboard-jazz.yml" "output/.github/workflows/patchboard-jazz.yml"
/usr/bin/cmp "expected/.github/workflows/patchboard-jazz.yml" "output/.github/workflows/patchboard-jazz.yml"
/usr/bin/shasum -a 256 "output/.github/workflows/patchboard-jazz.yml"
/bin/mkdir -p "output/docs/migration/wave51"
/bin/cp "expected/docs/migration/wave51/49-caption-designer-decision.md" "output/docs/migration/wave51/49-caption-designer-decision.md"
/usr/bin/cmp "expected/docs/migration/wave51/49-caption-designer-decision.md" "output/docs/migration/wave51/49-caption-designer-decision.md"
/usr/bin/shasum -a 256 "output/docs/migration/wave51/49-caption-designer-decision.md"
