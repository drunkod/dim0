# Wave 74 / 04-parent-conflict
Issue https://github.com/drunkod/dim0/issues/131
Baseline local 19ee7c2b6e1309bf80e529fa39f9ef8fc7893d7b.
Precedent https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave73/acceptance.md.
Use a second disposable fixture, delete child, change the existing parent via canonical CAS update and confirm a native restore. The actual HTTP refusal must be 409; no child or parent/sibling mutation after refusal.
All bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only these commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave74-changed-parent-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-changed-parent-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave74-changed-parent-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-changed-parent-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave74-changed-parent-proof.mjs
