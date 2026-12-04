# Wave 63 07-topic-focused-client-tests
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/325a37af8464c600424d5b2e5431743252b4877b
Wave62 specification and proof https://github.com/drunkod/dim0/blob/325a37af/docs/migration/wave62/acceptance.md
Extend Wave62 transport tests with v1 version and exact mutation receipt validation. Actual dialog with real QueryClient and controlled network: cancel both actions makes no request; stale frozen version despite rerender, no silent rebase; lost response retry byte-identical body; mounted identity replacement while delete pending, old cache invalidation only, B same-ID cache untouched, no old navigation callback. Test direct DOM and cache, not implementation mocks.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx
