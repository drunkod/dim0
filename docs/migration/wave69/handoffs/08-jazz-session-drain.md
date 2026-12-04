# Wave69 08-jazz-session-drain
Issue https://github.com/drunkod/dim0/issues/134
Pinned source https://github.com/drunkod/dim0/tree/e7326d46ef260717c384f8957f5775c5f9e8e614
Prior acceptance https://github.com/drunkod/dim0/blob/e7326d46/docs/migration/wave68/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Installed jazz-tools beta.5 create-jazz.d.ts revokeUser(subjectId) and create-jazz.js revokeUser end existing core sessions and pending authenticated admissions. Use the supported API and record its confirmed result, never use a guessed raw socket or count as proof. Exact fence must precede revocation. Private permissions already deny every direct client business mutation.
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-jazz-session-drain.ts output/integrations/patchboard/apps/server/src/account-adapters/account-jazz-session-drain.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-jazz-session-drain.ts output/integrations/patchboard/apps/server/src/account-adapters/account-jazz-session-drain.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-jazz-session-drain.ts
