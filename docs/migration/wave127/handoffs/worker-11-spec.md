# Wave127 exact corrective packet 11
Pinned base: adb3a33f1d92ed38ca99bc27ef325486db341303. Issue https://github.com/drunkod/dim0/issues/113
Central post-integration source review: Zod refinements may run on arrays that failed length/ID checks; explicitly short-circuit length and regex before accessing the two records/canonicalizing IDs, so invalid requests return domain validation rather than TypeError. Preserve exact prior unguarded stale-version-before-kind semantics; guarded path still checks ancestry before leaf version. No other change. Run real server guard and compatibility tests on final bytes.
Architect-owned final bytes and hashes. Execute exactly these literal copy commands in isolated output directory:
cp /Users/test/work/wave127-atomic-sheet-closeout/worker-11/expected/integrations/patchboard/apps/server/src/canvas-sheet-patch-guard.ts integrations/patchboard/apps/server/src/canvas-sheet-patch-guard.ts
cp /Users/test/work/wave127-atomic-sheet-closeout/worker-11/expected/integrations/patchboard/apps/server/src/canvas-versioned-patch.ts integrations/patchboard/apps/server/src/canvas-versioned-patch.ts
Then stop. Do not execute other commands, tests, builds, git, or agents; do not modify any other file. No independent design or edits. Report copy errors exactly.
