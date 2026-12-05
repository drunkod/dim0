# Wave 81 / 05-visible-activity-polling
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/81
Pinned local baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4.
Specification: docs/migration/wave81/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave80/contract.md ; docs/migration/wave80/acceptance.md.
Add strict client snapshot parser and abortable single-flight visible-board poll. Independent flag; unknown until a valid scoped response, exact expected identity headers and abortable same-origin /me revalidation before publish. 1500ms normal, 3000ms hard timeout, bounded 3/6/12s backoff. Drop stale sequences, retire previous epochs (bounded), clear on epoch transition until next valid response. Abort/clear on hidden, exit, scope change, unmount; new memoized external store per lifecycle. Test mocked transport/timers, no live request, no permission change.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/use-jazz-external-activity.ts output/webui/src/features/agent/jazz/use-jazz-external-activity.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/use-jazz-external-activity.ts output/webui/src/features/agent/jazz/use-jazz-external-activity.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/use-jazz-external-activity.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/use-jazz-external-activity.test.ts output/webui/src/features/agent/jazz/use-jazz-external-activity.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/use-jazz-external-activity.test.ts output/webui/src/features/agent/jazz/use-jazz-external-activity.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/use-jazz-external-activity.test.ts
