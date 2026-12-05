# Wave68 06-billing-lifecycle-and-ui
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/2084bdf6f0cd68b596ce0ca3bc7a843152770634
Prior acceptance https://github.com/drunkod/dim0/blob/2084bdf6/docs/migration/wave67/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Restore explicit test-mode-only checkout and portal controls on existing Jazz BillingScreen; use current account before and after dispatch, canonical prior checkout request, exact known HTTPS Stripe hosts. Preserve Wave67 disabled and read-only summary behavior. Real Jazz fixture exercises fixed Stripe HTTP adapter with synthetic transport only: lost customer response and stable idempotency, account-specific checkout/portal, invalid signature and unpaid notification zero changes, activation, scheduled expiry, delayed concurrent event refetch, old event cannot restore canceled tier, duplicate exact after restart, OSS. No provider traffic or actual charge.
/bin/mkdir -p output/webui/src/features/user-settings/api
/bin/cp expected/webui/src/features/user-settings/api/jazz-billing.ts output/webui/src/features/user-settings/api/jazz-billing.ts
/usr/bin/cmp expected/webui/src/features/user-settings/api/jazz-billing.ts output/webui/src/features/user-settings/api/jazz-billing.ts
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/api/jazz-billing.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/stripe-test-lifecycle.test.mjs output/integrations/patchboard/apps/server/test/stripe-test-lifecycle.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/stripe-test-lifecycle.test.mjs output/integrations/patchboard/apps/server/test/stripe-test-lifecycle.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/stripe-test-lifecycle.test.mjs
/bin/mkdir -p output/webui/src/features/user-settings/screens
/bin/cp expected/webui/src/features/user-settings/screens/jazz-billing-screen.tsx output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/usr/bin/cmp expected/webui/src/features/user-settings/screens/jazz-billing-screen.tsx output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
