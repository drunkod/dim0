# Wave 62 06-topic-ui-and-routes
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9791cef6a4076f82cef1c209c50873365df9a6fe
Reuse original topic card, original creation dialog markup, original Newsfeed sidebar navigation and welcome/grid. Jazz-only screen and guarded three routes use Jazz session, no legacy REST or automatic issue creation. List and read-only topic detail; unsupported generation/edit/delete explicitly unavailable, no fabricated issue data. Dialog waits real commit, preserves same UID/body on retry, freezes fields until close or confirmed response, shows error; legacy wrapper retains original background create+first-newsfeed behavior. Account scope provider shared between sidebar/page; keyed collection remount on account replacement. Add RU strings without rewriting existing translations. Root markup regression. Scope intentionally does not implement full subscription CRUD or newsletter pipeline.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/screens
/bin/cp expected/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx output/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx output/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/create-subscription-dialog.tsx output/webui/src/features/newsfeed/components/create-subscription-dialog.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/create-subscription-dialog.tsx output/webui/src/features/newsfeed/components/create-subscription-dialog.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/create-subscription-dialog.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/subscription-card.tsx output/webui/src/features/newsfeed/components/subscription-card.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/subscription-card.tsx output/webui/src/features/newsfeed/components/subscription-card.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/subscription-card.tsx
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/index.ts output/webui/src/routes/index.ts
/usr/bin/cmp expected/webui/src/routes/index.ts output/webui/src/routes/index.ts
/usr/bin/shasum -a 256 output/webui/src/routes/index.ts
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/cmp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/shasum -a 256 output/webui/src/routes/root-layout.tsx
/bin/mkdir -p output/webui/src/components/sidebar
/bin/cp expected/webui/src/components/sidebar/jazz-workspace-sidebar.tsx output/webui/src/components/sidebar/jazz-workspace-sidebar.tsx
/usr/bin/cmp expected/webui/src/components/sidebar/jazz-workspace-sidebar.tsx output/webui/src/components/sidebar/jazz-workspace-sidebar.tsx
/usr/bin/shasum -a 256 output/webui/src/components/sidebar/jazz-workspace-sidebar.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/root-layout.test.tsx output/webui/src/routes/root-layout.test.tsx
/usr/bin/cmp expected/webui/src/routes/root-layout.test.tsx output/webui/src/routes/root-layout.test.tsx
/usr/bin/shasum -a 256 output/webui/src/routes/root-layout.test.tsx
