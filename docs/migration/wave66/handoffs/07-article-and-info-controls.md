# Wave66 07-article-and-info-controls
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82734030134b550c30416d9dab91840417
Prior acceptance https://github.com/drunkod/dim0/blob/9114fe82/docs/migration/wave65/acceptance.md
Original article actions https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/view.tsx#L116
Render original subscription-level info editor in Info view instead of last issue tracker. Copy/Save as note/Mapify visible in ready article/grid/linear views only when no unsaved draft; hidden in history/info. Destination dialog lists only current writable Jazz boards, requires explicit choice/confirmation, cancel before dispatch, disable while busy; no inference on save, mapify missing remembered model visibly unavailable. Keep existing edit/read/delete and layout; English/Russian labels. No automatic navigation or legacy fallback.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx output/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx output/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/newsletter-board-actions.tsx output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/newsletter-board-actions.tsx output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
