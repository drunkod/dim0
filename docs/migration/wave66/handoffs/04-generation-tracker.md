# Wave66 04-generation-tracker
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82734030134b550c30416d9dab91840417
Prior acceptance https://github.com/drunkod/dim0/blob/9114fe82/docs/migration/wave65/acceptance.md
Original tracker https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/info.tsx
Original article actions https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/view.tsx#L116
Use subscription-owned tracker ahead of historical same-version issue fallback. On first successful enrichment, atomically seed topic tracker and advance topic version, freeze existing original create fingerprint, and leave issued article/source/tracker snapshot unchanged. Concurrent initial generation finishing against old version fails TOPIC_CHANGED instead of overwriting canonical tracker. User tracker edits persist for all later generations; existing article remains untouched. Refresh account-scoped topic list alongside issue cache on generation settlement. No live provider call, original Python pipeline contract unchanged.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/newsletters.ts output/integrations/patchboard/apps/server/src/newsletters.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/newsletters.ts output/integrations/patchboard/apps/server/src/newsletters.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/newsletters.ts
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-newsletters.ts output/webui/src/features/newsfeed/api/jazz-newsletters.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-newsletters.ts output/webui/src/features/newsfeed/api/jazz-newsletters.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-newsletters.ts
