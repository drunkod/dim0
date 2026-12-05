# Wave67 05-jazz-billing-presentation
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/b25962ca07477ec85bdadc88b0577cbc012ab2dc
Prior acceptance https://github.com/drunkod/dim0/blob/b25962ca/docs/migration/wave66/acceptance.md
Architect has verified the issue and exact source; links are human provenance, not browsing tasks. All required implementation bytes are below expected/. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Restore protected /settings/billing in existing Jazz shell and passkey return allowlist; legacy route still uses requireVerifiedAuth through requireBoardAuth and legacy BillingScreen remains unchanged. Account-scoped summary provider uses real verified identity, expected-account fence, generation/abort invalidation on storage/focus/path changes; clears stale account summary and makes zero requests on local-only routes. Reuse original current-subscription cards/tier badge, status and expiry; only show server-owned board limit, no fake prices or payment controls. Disabled OSS no upgrade prompt. Board catalogue uses the returned account-specific limit/count; 402 is explicit; local adoption retains journal and retry. Existing legacy node limit store stays off in Jazz until other server quotas implemented; universal folder guard unchanged. Translate new labels EN/RU. See original billing-screen.tsx and settings-screen.tsx at 1bf00bae.
/bin/mkdir -p output/webui/src/features/user-settings/api
/bin/cp expected/webui/src/features/user-settings/api/jazz-billing.ts output/webui/src/features/user-settings/api/jazz-billing.ts
/usr/bin/cmp expected/webui/src/features/user-settings/api/jazz-billing.ts output/webui/src/features/user-settings/api/jazz-billing.ts
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/api/jazz-billing.ts
/bin/mkdir -p output/webui/src/features/user-settings/api
/bin/cp expected/webui/src/features/user-settings/api/jazz-billing-context.ts output/webui/src/features/user-settings/api/jazz-billing-context.ts
/usr/bin/cmp expected/webui/src/features/user-settings/api/jazz-billing-context.ts output/webui/src/features/user-settings/api/jazz-billing-context.ts
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/api/jazz-billing-context.ts
/bin/mkdir -p output/webui/src/features/user-settings/api
/bin/cp expected/webui/src/features/user-settings/api/jazz-billing-scope.tsx output/webui/src/features/user-settings/api/jazz-billing-scope.tsx
/usr/bin/cmp expected/webui/src/features/user-settings/api/jazz-billing-scope.tsx output/webui/src/features/user-settings/api/jazz-billing-scope.tsx
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/api/jazz-billing-scope.tsx
/bin/mkdir -p output/webui/src/features/user-settings/screens
/bin/cp expected/webui/src/features/user-settings/screens/jazz-billing-screen.tsx output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/usr/bin/cmp expected/webui/src/features/user-settings/screens/jazz-billing-screen.tsx output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/screens/jazz-billing-screen.tsx
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/cmp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/shasum -a 256 output/webui/src/routes/root-layout.tsx
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/index.ts output/webui/src/routes/index.ts
/usr/bin/cmp expected/webui/src/routes/index.ts output/webui/src/routes/index.ts
/usr/bin/shasum -a 256 output/webui/src/routes/index.ts
/bin/mkdir -p output/webui/src/features/user-settings/screens
/bin/cp expected/webui/src/features/user-settings/screens/settings-screen.tsx output/webui/src/features/user-settings/screens/settings-screen.tsx
/usr/bin/cmp expected/webui/src/features/user-settings/screens/settings-screen.tsx output/webui/src/features/user-settings/screens/settings-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/screens/settings-screen.tsx
/bin/mkdir -p output/webui/src/features/user-settings/components
/bin/cp expected/webui/src/features/user-settings/components/tier-badge.tsx output/webui/src/features/user-settings/components/tier-badge.tsx
/usr/bin/cmp expected/webui/src/features/user-settings/components/tier-badge.tsx output/webui/src/features/user-settings/components/tier-badge.tsx
/usr/bin/shasum -a 256 output/webui/src/features/user-settings/components/tier-badge.tsx
/bin/mkdir -p output/webui/src
/bin/cp expected/webui/src/store.ts output/webui/src/store.ts
/usr/bin/cmp expected/webui/src/store.ts output/webui/src/store.ts
/usr/bin/shasum -a 256 output/webui/src/store.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-boards-page.tsx output/webui/src/features/board/jazz/jazz-boards-page.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-boards-page.tsx output/webui/src/features/board/jazz/jazz-boards-page.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-boards-page.tsx
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/promote-local-jazz-board.ts output/webui/src/features/board/jazz/promote-local-jazz-board.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/promote-local-jazz-board.ts output/webui/src/features/board/jazz/promote-local-jazz-board.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/promote-local-jazz-board.ts
/bin/mkdir -p output/webui/src/features/signin/components
/bin/cp expected/webui/src/features/signin/components/passkey-return.ts output/webui/src/features/signin/components/passkey-return.ts
/usr/bin/cmp expected/webui/src/features/signin/components/passkey-return.ts output/webui/src/features/signin/components/passkey-return.ts
/usr/bin/shasum -a 256 output/webui/src/features/signin/components/passkey-return.ts
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
