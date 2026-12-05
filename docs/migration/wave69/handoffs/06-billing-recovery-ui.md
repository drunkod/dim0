# Wave69 06-billing-recovery-ui
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Expose an explicit deliberate replacement action on confirmed expiry, preserving identity and stable retry key. Record missing real Stripe test configuration rather than inventing acceptance.
/bin/mkdir -p output/webui/src/features/user-settings/api
/bin/cp expected/webui/src/features/user-settings/api/jazz-billing.ts output/webui/src/features/user-settings/api/jazz-billing.ts
/usr/bin/cmp expected/webui/src/features/user-settings/api/jazz-billing.ts output/webui/src/features/user-settings/api/jazz-billing.ts
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/api/jazz-billing.ts
/bin/mkdir -p output/webui/src/features/user-settings/screens
/bin/cp expected/webui/src/features/user-settings/screens/jazz-billing-screen.tsx output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/usr/bin/cmp expected/webui/src/features/user-settings/screens/jazz-billing-screen.tsx output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
/bin/mkdir -p output/docs/migration/wave69
/bin/cp expected/docs/migration/wave69/130-provider-qualification.md output/docs/migration/wave69/130-provider-qualification.md
/usr/bin/cmp expected/docs/migration/wave69/130-provider-qualification.md output/docs/migration/wave69/130-provider-qualification.md
/usr/bin/shasum -a 256 output/docs/migration/wave69/130-provider-qualification.md
