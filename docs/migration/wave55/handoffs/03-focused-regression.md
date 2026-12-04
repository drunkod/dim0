# Wave 55 03-focused-regression
Issue: https://github.com/drunkod/dim0/issues/117
Pinned baseline: https://github.com/drunkod/dim0/tree/ea25d9246a8b974e9842b752ff5875ccc4d137ab
Prior acceptance: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/docs/migration/wave54/acceptance.md
Shared tools: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/webui/src/features/agent/jazz/board-tools.ts
Run the real agent loop with mocked thread/role authority and actual shared board tool transport. Prove plain, editor, viewer, invalid override, detach, detach/re-attach ABA, membership loss, role downgrade and changed-account paths. Assert exactly one edit request to the original board on success and zero mutation requests for all rejected paths.
The complete replacement files are authored by the architect. Execute only the following literal commands and stop. No independent editing, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
