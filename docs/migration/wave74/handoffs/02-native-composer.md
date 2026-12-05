# Wave 74 / 02-native-composer
Issue https://github.com/drunkod/dim0/issues/131
Baseline local 19ee7c2b6e1309bf80e529fa39f9ef8fc7893d7b.
Precedent https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave73/acceptance.md.
Use the shipped model-settings UI and board composer. Script only the provider transport; use the existing confirmation dialog. Count actual restore HTTP requests. Denial must produce user_declined and zero requests. Approval must restore exact canonical payload; no mock of Jazz or HTTP. Reuse the native turn helper for conflict.
All bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only these commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs
