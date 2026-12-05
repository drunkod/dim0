# Wave 85 / 10-conflict-resolution-helium-journey
Issues: https://github.com/drunkod/dim0/issues/112, https://github.com/drunkod/dim0/issues/113
Pinned local baseline 3bc257251acd6d927c939cc3df51ceda84e90830.
Specification: docs/migration/wave85/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave84/acceptance.md ; prior board-adoption and offline-markdown tests.
Real paired offline drafts and persistent cold restart, two same-owner concurrent canonical pair edits, reconnect both stale originals to conflicts. Actual UI review both values and version 2, cancel preserves both, Keep current removes one only with no mutation, Apply creates fresh request at v2 then real commit/lost reply, cold restart exact retry, one version advance v3 and original receipt, no unrelated/offline writes. Both new journeys use one build, unchanged Wave84 runner paths remain. No grants.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave85-offline-conflict-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave85-offline-conflict-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave85-offline-conflict-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave85-offline-conflict-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave85-offline-conflict-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
