# Wave 63 05-topic-edit-delete-interface
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/325a37af8464c600424d5b2e5431743252b4877b
Wave62 specification and proof https://github.com/drunkod/dim0/blob/325a37af/docs/migration/wave62/acceptance.md
Retain original SubscriptionCard context menu Delete (localized only in Jazz), detail card, original pencil/check/cancel icons and field styling from newsfeeds/info.tsx; present bounded atomic title+raw description edit dialog and confirmed delete. No fake keywords/seed/enrichment controls. Frozen row/version when action opens; no silent rebase if list refreshes. Cancel dispatches nothing. Pending cannot double submit/close. Unknown commit keeps exact request/body frozen and retryable; definitive stale/denied blocks retry until close/reopen. Dialog remains mounted while list invalidates, and only mounted initiating account may complete/navigation. Confirmed delete returns detail route to list; list deletes stay list. No legacy mode behavior change. Account-keyed collection already remounts on identity replacement.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/screens
/bin/cp expected/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/screens/jazz-subscriptions.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.tsx output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.tsx output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.tsx
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/subscription-card.tsx output/webui/src/features/newsfeed/components/subscription-card.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/subscription-card.tsx output/webui/src/features/newsfeed/components/subscription-card.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/subscription-card.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
