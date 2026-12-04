# Wave 63 04-topic-client
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/325a37af8464c600424d5b2e5431743252b4877b
Wave62 specification and proof https://github.com/drunkod/dim0/blob/325a37af/docs/migration/wave62/acceptance.md
Add JazzTopicSubscription type with required version and owner; validate list/create responses, create receipt v1. New mutate transport sends original expected account and frozen command to /mutate; validates result identity, version increment, deleted flag, replay boolean. Typed status/code error. Await invalidation only of exact initiating account list; no optimistic overwrite or late receipt data applied. Existing shared scoped list drives sidebar and detail.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-subscriptions.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-subscriptions.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
