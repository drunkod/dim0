# Wave 70 03-document-badge
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/c8223e22c01c294532201427d327a9b3e0e37089
Prior acceptance https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
CodeGraph HarnessToolbarMore, root-layout activation, shared document-plan-limit.ts. For synced Jazz use only ready verified account summary, count-only while pending/OSS/local, preserve legacy badge and all actions. Enable existing billing provider for /boards/ paths, not local. UI tests retain original RU and action assertions.
/bin/mkdir -p output/webui/src/features/board/harness/chrome
/bin/cp expected/webui/src/features/board/harness/chrome/toolbar-more.tsx output/webui/src/features/board/harness/chrome/toolbar-more.tsx
/usr/bin/cmp expected/webui/src/features/board/harness/chrome/toolbar-more.tsx output/webui/src/features/board/harness/chrome/toolbar-more.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/chrome/toolbar-more.tsx
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/cmp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/shasum -a 256 output/webui/src/routes/root-layout.tsx
/bin/mkdir -p output/webui/src/features/board/harness/chrome
/bin/cp expected/webui/src/features/board/harness/chrome/toolbar-more.test.tsx output/webui/src/features/board/harness/chrome/toolbar-more.test.tsx
/usr/bin/cmp expected/webui/src/features/board/harness/chrome/toolbar-more.test.tsx output/webui/src/features/board/harness/chrome/toolbar-more.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/chrome/toolbar-more.test.tsx
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/root-layout.test.tsx output/webui/src/routes/root-layout.test.tsx
/usr/bin/cmp expected/webui/src/routes/root-layout.test.tsx output/webui/src/routes/root-layout.test.tsx
/usr/bin/shasum -a 256 output/webui/src/routes/root-layout.test.tsx
