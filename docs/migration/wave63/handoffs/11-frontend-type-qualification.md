# Wave63 frontend type qualification
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/325a37af
Full app tsc catches TS1294 parameter properties with erasableSyntaxOnly. Replace them with explicit readonly fields and assignments, identical constructor runtime semantics. Eight getByRole options use Playwright exact; testing-library role options have no exact flag, string name matching already exact. Remove only those eight flags, preserve assertions, not getByLabelText options. Copy the full architect-authored files literally. No design, edits, builds, tests, commits or pushes.
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-subscriptions.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-subscriptions.ts output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-subscriptions.ts
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/jazz-topic-mutation-dialog.test.tsx
