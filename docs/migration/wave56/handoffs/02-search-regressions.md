# Wave 56 02-search-regressions
Issue: https://github.com/drunkod/dim0/issues/117
Pinned tree: https://github.com/drunkod/dim0/tree/014116677067d44f74a772cf2e19a510b5f55e6e
Prior proof: https://github.com/drunkod/dim0/blob/014116677067d44f74a772cf2e19a510b5f55e6e/docs/migration/wave55/acceptance.md
Use real runGlobalTurn/agent-loop and existing board-tool transport with a mock authoritative directory containing two accessible boards. Search response depends on request board. Assert Viewer pagination across empty page, exact board scope, no foreign match, reject board_id injection, plain fabricated search denied, delayed detach blocks read and mid-read reassociation prevents delivery of result. Preserve all eight Wave 55 regressions. Source: https://github.com/drunkod/dim0/blob/014116677067d44f74a772cf2e19a510b5f55e6e/webui/src/features/agent/jazz/jazz-global-turn.test.ts.
The complete replacement files are architect-authored. Execute ONLY these literal commands. No design, edits, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
