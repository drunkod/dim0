# Wave66 02-tracker-cas-and-route
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82734030134b550c30416d9dab91840417
Prior acceptance https://github.com/drunkod/dim0/blob/9114fe82/docs/migration/wave65/acceptance.md
Original tracker https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/info.tsx
Original article actions https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/view.tsx#L116
Extend existing mutation contract with kind tracker, exactly one allowed description/keywords/seedSources field. Freeze original create fingerprint before write; preserve topic/title/raw description/subtopics/other fields. Canonical full tracker or prior snapshot merged into one versioned transaction and existing receipt. Delete clears tracker. List projects original property envelopes. Existing edit/delete fingerprints unchanged; topic create replay remains original v1. Raise existing request bound to 1 MiB for tracker. Optional expected-account fence on canvas endpoints used by article actions; no change for old clients.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/topic-subscriptions.ts output/integrations/patchboard/apps/server/src/topic-subscriptions.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/topic-subscriptions.ts output/integrations/patchboard/apps/server/src/topic-subscriptions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/topic-subscriptions.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
