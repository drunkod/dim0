# Wave 89 / 10-three-save-persistent-helium
Issues: https://github.com/drunkod/dim0/issues/112, https://github.com/drunkod/dim0/issues/113
Pinned local baseline 298b237ce204dc26bb9f5a39f037e5895b69957c.
Specification: docs/migration/wave89/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave88/acceptance.md ; prior board-adoption and offline-markdown tests.
Actual three explicit offline saves (pair, pair, title only), persistent restart, both success and conflict variants on separate disposable boards. Success loses first ack then replays exact receipt before second/third; final v4. Conflict first real 409, both successors zero dispatch, three distinct review regions, cancel and restart, fresh explicit apply inherits second body; lose ack and replay exactly once, final v3. Retain old acceptance runners adjusted only for intentional larger capacity. One frontend build; three journeys; required suite follows.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave89-ordered-sequence-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave89-ordered-sequence-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave89-ordered-sequence-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave89-ordered-sequence-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave89-ordered-sequence-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave88-offline-chain-conflict-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave88-offline-chain-conflict-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave88-offline-chain-conflict-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave88-offline-chain-conflict-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave88-offline-chain-conflict-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
