# Wave66 03-tracker-client-editor
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82734030134b550c30416d9dab91840417
Prior acceptance https://github.com/drunkod/dim0/blob/9114fe82/docs/migration/wave65/acceptance.md
Original tracker https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/info.tsx
Original article actions https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/view.tsx#L116
Add tracker command to existing account-keyed mutation hook. Restore original info panel edit/cancel/save pencil and check controls, description textarea, keyword badges, editable seed source list. One field per save, freeze version and retry identity, show stale conflict and retain draft, require explicit Use latest version for this draft before rebasing (never auto-rebase). Account-keyed parent unmount prevents late callback. Title/raw description remain original topic controls; subtopics displayed read-only. Reuse shared account list/cache and current topic projection.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-subscriptions.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-subscriptions.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/jazz-subscription-info.tsx output/webui/src/features/newsfeed/components/jazz-subscription-info.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/jazz-subscription-info.tsx output/webui/src/features/newsfeed/components/jazz-subscription-info.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/jazz-subscription-info.tsx
