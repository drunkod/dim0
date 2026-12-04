# Wave66 06-mapify-adapter
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82734030134b550c30416d9dab91840417
Prior acceptance https://github.com/drunkod/dim0/blob/9114fe82/docs/migration/wave65/acceptance.md
Original article actions https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/view.tsx#L116
Reuse runJazzAnswerTransform Mapify rooted-tree validation, existing provider resolver, frozen pending plan and atomic Jazz diagram service. Scratch board store only for tool context, no live board store or legacy endpoint. Explicit root destination selected by user, scoped pending key includes subject/account/topic/issue/version/board/action. Use remembered configured model on device or existing pending plan; no new model configuration store. Before/after planning verify exact origin issue and current writable board; expected-account header fences actual diagram POST and resolution. No destination from model arguments. Cancellation before dispatch leaves board unchanged.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-answer-transform.ts output/webui/src/features/agent/jazz/jazz-answer-transform.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-answer-transform.ts output/webui/src/features/agent/jazz/jazz-answer-transform.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-answer-transform.ts
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts output/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts output/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts
