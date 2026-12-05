# Wave101 exact test assertion correction
Issue https://github.com/drunkod/dim0/issues/113. Base d8b9f9da5e6d41a5554e8259b864d1c9d7dfb097, verified worker04. Typecheck and lint reject unused saved at line126 in same-version different live parent test. Replace the state-only assertion with an exact comparison against saved plus state conflict and geometryStale true; all original parent, no dispatch, no apply and retention assertions preserved.
Execute only:
cp /Users/test/work/wave101-2w6wg32e/worker-11/expected/webui/src/features/board/jazz/jazz-offline-folder-geometry.test.ts webui/src/features/board/jazz/jazz-offline-folder-geometry.test.ts
Stop. No other commands, tests, builds, dependencies, editing, research, Git or delegation. If copy fails report error.
