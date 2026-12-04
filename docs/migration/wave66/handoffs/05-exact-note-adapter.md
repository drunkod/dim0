The architect has already inspected the exact pinned source and GitHub issue. issue-129.json is the authoritative captured issue text. URLs below are provenance for the human integrator, not instructions to browse or query GitHub. All required implementation bytes are supplied under expected/. Do not fetch, analyze, modify or independently verify upstream source. Your sole job is to execute the exact copy and checksum commands below.

# Wave66 05-exact-note-adapter
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9114fe82734030134b550c30416d9dab91840417
Prior acceptance https://github.com/drunkod/dim0/blob/9114fe82/docs/migration/wave65/acceptance.md
Original article actions https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/newsfeed/components/newsfeeds/view.tsx#L116
Use existing canonical note write/read API with optional expected-account header; no provider/model in Save as note. Verify exact displayed private issue version/body and current writable directory before and after each network stage. Place at root beneath existing nodes using canonical position/size envelope. Exact 16k-character contract; larger articles explicitly refused, not clipped. Freeze a generated note ID in per-tab storage before submission; uncertain write only reconciles original ID/body, never sends a second write or resurrects deleted ID. Clear after confirmed record, explicit later click can create another note. Reuse shared account/destination guard for mapify.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-canvas-api.ts output/webui/src/features/board/jazz/jazz-canvas-api.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-canvas-api.ts output/webui/src/features/board/jazz/jazz-canvas-api.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-canvas-api.ts
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-newsletter-export-scope.ts output/webui/src/features/newsfeed/api/jazz-newsletter-export-scope.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-newsletter-export-scope.ts output/webui/src/features/newsfeed/api/jazz-newsletter-export-scope.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-newsletter-export-scope.ts
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-newsletter-note.ts output/webui/src/features/newsfeed/api/jazz-newsletter-note.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-newsletter-note.ts output/webui/src/features/newsfeed/api/jazz-newsletter-note.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-newsletter-note.ts
