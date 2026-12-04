# Wave 71 04-toolbar-entitlements
Issue https://github.com/drunkod/dim0/issues/130
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline 8f166fcf7def8a54b53fd064f7f3dc15d6155ea8; docs/migration/wave70/acceptance.md. Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Reuse shared Jazz registry via verified scope. Update both applet and sandbox badges and create gesture guard; preserve legacy/folder behavior, count-only unknown/OSS/local, keep actual server authoritative. Surface only documented quota codes. UI tests cover plan/account transitions and original menu actions.
/bin/mkdir -p output/webui/src/features/board/lib
/bin/cp expected/webui/src/features/board/lib/jazz-node-limit.ts output/webui/src/features/board/lib/jazz-node-limit.ts
/usr/bin/cmp expected/webui/src/features/board/lib/jazz-node-limit.ts output/webui/src/features/board/lib/jazz-node-limit.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/lib/jazz-node-limit.ts
/bin/mkdir -p output/webui/src/features/board/harness/chrome
/bin/cp expected/webui/src/features/board/harness/chrome/toolbar-more.tsx output/webui/src/features/board/harness/chrome/toolbar-more.tsx
/usr/bin/cmp expected/webui/src/features/board/harness/chrome/toolbar-more.tsx output/webui/src/features/board/harness/chrome/toolbar-more.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/chrome/toolbar-more.tsx
/bin/mkdir -p output/webui/src/features/board/harness/canvas
/bin/cp expected/webui/src/features/board/harness/canvas/use-create-handlers.ts output/webui/src/features/board/harness/canvas/use-create-handlers.ts
/usr/bin/cmp expected/webui/src/features/board/harness/canvas/use-create-handlers.ts output/webui/src/features/board/harness/canvas/use-create-handlers.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/canvas/use-create-handlers.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-canvas-api.ts output/webui/src/features/board/jazz/jazz-canvas-api.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-canvas-api.ts output/webui/src/features/board/jazz/jazz-canvas-api.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-canvas-api.ts
/bin/mkdir -p output/webui/src/features/board/harness/chrome
/bin/cp expected/webui/src/features/board/harness/chrome/toolbar-more.test.tsx output/webui/src/features/board/harness/chrome/toolbar-more.test.tsx
/usr/bin/cmp expected/webui/src/features/board/harness/chrome/toolbar-more.test.tsx output/webui/src/features/board/harness/chrome/toolbar-more.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/chrome/toolbar-more.test.tsx
/bin/mkdir -p output/webui/src/features/board/lib
/bin/cp expected/webui/src/features/board/lib/jazz-node-limit.test.ts output/webui/src/features/board/lib/jazz-node-limit.test.ts
/usr/bin/cmp expected/webui/src/features/board/lib/jazz-node-limit.test.ts output/webui/src/features/board/lib/jazz-node-limit.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/lib/jazz-node-limit.test.ts
