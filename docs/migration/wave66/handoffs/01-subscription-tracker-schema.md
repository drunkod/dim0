# Wave66 01-subscription-tracker-schema
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82734030134b550c30416d9dab91840417
Prior acceptance https://github.com/drunkod/dim0/blob/9114fe82/docs/migration/wave65/acceptance.md
Original tracker https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/info.tsx
Original article actions https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/view.tsx#L116
Add one default-empty string field containing validated canonical tracker JSON to existing account-private topicSubscriptions. Empty means not initialized, not a fabricated tracker. Existing row identity and all permission tables unchanged. Export helper to read canonical tracker, or derive same-version ready Wave65 snapshot on upgrade. Never mutate historical issue tracker. Integrator generates migration and bindings; no worker build.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/schema.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/topic-tracker.ts output/integrations/patchboard/apps/server/src/topic-tracker.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/topic-tracker.ts output/integrations/patchboard/apps/server/src/topic-tracker.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/topic-tracker.ts
