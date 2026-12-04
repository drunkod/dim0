# Wave 62 05-topic-client-and-scope
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9791cef6a4076f82cef1c209c50873365df9a6fe
New same-origin transport and React Query hooks scoped by subject and account, exact response checks and invalidation, no legacy token or optimistic rows. Shared session provider active only for subscription routes, actual currentJazzIdentity, clear on identity change, generation fence, focus/visible periodic refresh. Never authenticate from stored identity. Focused transport tests validate keys, expected header, response owner and frozen UID.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-subscriptions.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-subscriptions.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-topic-scope.tsx output/webui/src/features/newsfeed/api/jazz-topic-scope.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-topic-scope.tsx output/webui/src/features/newsfeed/api/jazz-topic-scope.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-topic-scope.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-subscriptions.test.ts
