# Wave 78 / 10-qualification-hand-in
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/134
Pinned local baseline ce797239f2b2229bf50c45948fcfe24713b605d0.
Specification: docs/migration/wave78/contract.md. Precedent: docs/migration/wave77/contract.md, acceptance.md; docs/migration/wave76/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162. Read-only issue context: #118 managed/BYOK parity and #134 exact durable lifecycle.
Register two server regression files in existing required integration chain, new paired browser test command/dispatch only. For Wave78 --helium use installed Helium executable for actual persistent profile and both restarts (not default headless Playwright Chromium). Reuse existing fixture isolation, options and cleanup. Add two RU copy entries. Contract and release comparison pinned before launch. Integrator executes baseline regression before applying code, focused tests and strict TS/lint, one shared browser build and complete integration on final source. Report failures and exact evidence, do not claim qualification ahead of tests.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
/bin/mkdir -p output/docs/migration/wave78
/bin/cp expected/docs/migration/wave78/contract.md output/docs/migration/wave78/contract.md
/usr/bin/cmp expected/docs/migration/wave78/contract.md output/docs/migration/wave78/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave78/contract.md
/bin/mkdir -p output/docs/migration/wave78
/bin/cp expected/docs/migration/wave78/release-comparison.md output/docs/migration/wave78/release-comparison.md
/usr/bin/cmp expected/docs/migration/wave78/release-comparison.md output/docs/migration/wave78/release-comparison.md
/usr/bin/shasum -a 256 output/docs/migration/wave78/release-comparison.md
