# Wave 84 / 10-paired-offline-helium-journey
Issues: https://github.com/drunkod/dim0/issues/112, https://github.com/drunkod/dim0/issues/113
Pinned local baseline 2087d458ff00547d5b1f9f43941525e8b97fc844.
Specification: docs/migration/wave84/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave83/acceptance.md ; prior board-adoption and offline-markdown tests.
Reuse proven Wave83 CDP session and same-origin connectivity check. Actual save/cancel paired fields, both persisted and shown collapsed/reopened after cold restart, real commit/lost reply, exact versioned retry and conflict against concurrent same-owner atomic pair, one receipt/version advance, no unrelated/offline writes. Run new multi-folder and pair and both Wave83 compatibility journeys against one build; pair gets separate disposable board title. No invitations or tool grants.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave84-offline-title-body-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave84-offline-title-body-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave84-offline-title-body-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave84-offline-title-body-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave84-offline-title-body-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
