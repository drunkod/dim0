# Wave 75 / 09-qualification
Issue https://github.com/drunkod/dim0/issues/118
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
Register only the new server contract regression once in the existing required test:integration list. Register one narrow-chrome Helium journey for both chat surfaces and the newsletter proof; reuse the already supported isolated newsletter pipeline helper. Add only the four Russian strings required by the new controls. No dependency, auth, billing or existing acceptance changes. Integrator will verify full typecheck, focused tests and one complete integration run plus the browser journey.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
