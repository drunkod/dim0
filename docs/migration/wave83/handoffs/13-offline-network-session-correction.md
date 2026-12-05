# Wave 83 / 13-offline-network-session-correction
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
The first actual browser journey passed four-child adoption and offline title draft persistence, but diagnostics showed ERR_INTERNET_DISCONNECTED on /me after reconnect and zero patch requests. Reuse owner.offlineCdp from restartOwnerProfile (as existing offline-size proof does) rather than creating a second CDP network session; prove real /me connectivity after toggling. Retry only offline title via optional test flag; all receipt and conflict assertions retained; no runtime or authorization change.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
