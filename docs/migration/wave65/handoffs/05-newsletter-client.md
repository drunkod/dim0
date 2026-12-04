# Wave65 05-newsletter-client
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior acceptance https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave64/acceptance.md
Original newsletter API https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/subscriptions.py
One shared account-keyed generate operation for initial topic and manual creation, stable initial ID from topic UUID and fixed namespace, caller retry exact ID. Strict response account/topic/issue/version, list omits content and deleted rows, detail includes ready article. Refresh initiating account/topic only; never inject replayed receipt or stale account into visible cache. Focused transport tests for lost response, wrong account, list/detail contract, stale receipt.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-newsletters.ts output/webui/src/features/newsfeed/api/jazz-newsletters.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-newsletters.ts output/webui/src/features/newsfeed/api/jazz-newsletters.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-newsletters.ts
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-newsletters.test.ts output/webui/src/features/newsfeed/api/jazz-newsletters.test.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-newsletters.test.ts output/webui/src/features/newsfeed/api/jazz-newsletters.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-newsletters.test.ts
