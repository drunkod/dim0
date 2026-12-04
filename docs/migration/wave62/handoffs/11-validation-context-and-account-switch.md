# Wave62 qualification corrections
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9791cef6
Initial real-store test rejects blank topic correctly, but Zod v3 wording differs; assert semantic too_small issue at topic. Split context and hook from provider to satisfy existing Fast Refresh rule; behavior unchanged. Extend actual browser acceptance with ordinary sibling sign-out and passkey registration, original tab remains mounted, old topic and cached description disappear, expected old account refused. Reuse prior exact workflow https://github.com/drunkod/dim0/blob/9791cef6/integrations/patchboard/apps/web/test/helpers/wave51-global-proof.mjs . Copy complete architect-authored files literally, no design, edits, builds, tests, commits or pushes.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/topic-subscriptions.test.mjs
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-topic-context.ts output/webui/src/features/newsfeed/api/jazz-topic-context.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-topic-context.ts output/webui/src/features/newsfeed/api/jazz-topic-context.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-topic-context.ts
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-topic-scope.tsx output/webui/src/features/newsfeed/api/jazz-topic-scope.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-topic-scope.tsx output/webui/src/features/newsfeed/api/jazz-topic-scope.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-topic-scope.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/screens
/bin/cp expected/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx output/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx output/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/jazz-subscription-navigation.tsx
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs output/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs output/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs
