# Wave 80 / 04-english-russian-copy
Issues: https://github.com/drunkod/dim0/issues/60
Pinned local baseline 3afaf5b626452ef53d8d3a28e15399e1bff285cc.
Specification: docs/migration/wave80/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave79/contract.md ; docs/migration/wave79/acceptance.md.
English source keys are fallback; append exactly five RU strings using existing translation infrastructure. Explicit unknown and not monitored, not idle/active. Native unavailable setup stays honest. No unrelated translation or typography changes.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
