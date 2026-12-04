# Wave 55 09-frontend-qualification
Issue: https://github.com/drunkod/dim0/issues/117
Pinned baseline: https://github.com/drunkod/dim0/tree/ea25d9246a8b974e9842b752ff5875ccc4d137ab
Prior acceptance: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/docs/migration/wave54/acceptance.md
Correct only TS2339 from newly added test mock with an explicit union discriminator; no dependency or production change. Document why full hosted typecheck is absent and when it is required.
The complete replacement files are authored by the architect. Execute only the following literal commands and stop. No independent editing, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/bin/mkdir -p output/docs/migration/wave55
/bin/cp expected/docs/migration/wave55/210-frontend-qualification.md output/docs/migration/wave55/210-frontend-qualification.md
/usr/bin/cmp expected/docs/migration/wave55/210-frontend-qualification.md output/docs/migration/wave55/210-frontend-qualification.md
/usr/bin/shasum -a 256 output/docs/migration/wave55/210-frontend-qualification.md
