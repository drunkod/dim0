# Wave67 04-entitlement-and-route
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/b25962ca07477ec85bdadc88b0577cbc012ab2dc
Prior acceptance https://github.com/drunkod/dim0/blob/b25962ca/docs/migration/wave66/acceptance.md
Architect has verified the issue and exact source; links are human provenance, not browsing tasks. All required implementation bytes are below expected/. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Original create/adopt both share the owner-only free cap: https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/boards.py#L38 . One server resolver (03), no copied frontend quota constants. In new-board transaction count owned boards and write account-keyed quota version before insert; free 5, paid/unconfigured unlimited. Existing adoption replay returns BEFORE quota check; new adoption cap before any writes. Direct create retries only confirmed serialization conflicts, never unknown commits. Map quota denial to 402. Add session-derived account billing GET and read-only account deletion preflight route (worker 07 owns implementation; worker 04 owns shared route file); no delete or payment mutation endpoints. Preserve unconfigured OSS direct insertion.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/jazz-board-quota.ts output/integrations/patchboard/apps/server/src/jazz-board-quota.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/jazz-board-quota.ts output/integrations/patchboard/apps/server/src/jazz-board-quota.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/jazz-board-quota.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/board-adoption.ts output/integrations/patchboard/apps/server/src/board-adoption.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/board-adoption.ts output/integrations/patchboard/apps/server/src/board-adoption.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/board-adoption.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
