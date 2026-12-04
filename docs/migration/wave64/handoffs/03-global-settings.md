# Wave64 03-global-settings
Issue https://github.com/drunkod/dim0/issues/117
Pinned source https://github.com/drunkod/dim0/tree/fba4d9828dd962a89ff09ca2c26ae3cbb93fa829
Prior acceptance https://github.com/drunkod/dim0/blob/fba4d982/docs/migration/wave63/117-closure-review.md
Combine existing account-keyed web and interpreter preferences (same storage keys as board assistant), existing translated labels and provider availability selectors, independent fetch/preview toggles, Daytona enable/key/remember/forget and explicit code auto-allow. New settings load on account-keyed remount; no credential storage without existing opt-in. Pass both settings to turn. Retain confirmation dialog and verify before standing code permission. Scroll settings dialog on small viewport. Include exact sticky terminal notice fix from packet 01 on current branch.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
