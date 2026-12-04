# Wave65 06-original-newsletter-views
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior acceptance https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave64/acceptance.md
Original newsletter API https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/subscriptions.py
Keep original history card, Create new tile and toolbar/grid as shared presentational components; legacy adapters retain original behavior. Jazz list/detail uses original routes and source annotations, displays actual pending/failed/unavailable, article edit/read/unread/delete with frozen receipt and explicit retry, stale rejection and retained latest source, copy action, info view shows stored tracker. Topic creation calls same generation hook only when configured and stable initial issue ID. Scoped account remount and invalidation; no legacy newsfeed requests. Russian strings added without replacing prior wording. Original board SaveAsNote/mapify integration and editable enriched tracker remain separate acceptance gaps; do not call legacy board APIs from new panel.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/components/newsfeeds
/bin/cp expected/webui/src/features/newsfeed/components/newsfeeds/card.tsx output/webui/src/features/newsfeed/components/newsfeeds/card.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/newsfeeds/card.tsx output/webui/src/features/newsfeed/components/newsfeeds/card.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/newsfeeds/card.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components/newsfeeds
/bin/cp expected/webui/src/features/newsfeed/components/newsfeeds/create-new.tsx output/webui/src/features/newsfeed/components/newsfeeds/create-new.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/newsfeeds/create-new.tsx output/webui/src/features/newsfeed/components/newsfeeds/create-new.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/newsfeeds/create-new.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components/newsfeeds
/bin/cp expected/webui/src/features/newsfeed/components/newsfeeds/top-panel.tsx output/webui/src/features/newsfeed/components/newsfeeds/top-panel.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/newsfeeds/top-panel.tsx output/webui/src/features/newsfeed/components/newsfeeds/top-panel.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/newsfeeds/top-panel.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/screens
/bin/cp expected/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx output/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx output/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/jazz-newsfeed-panel.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
