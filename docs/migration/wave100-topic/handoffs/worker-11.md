# Wave100 hosted diagnostic correction
Issue https://github.com/drunkod/dim0/issues/129; base ee56d8646935d53285adbf5ca19a7c993bcd71db, verified worker01 output.
The actual Wave63 hosted job uploads only diagnostics/. Place the synthetic topic boundary file there, recording actual input before its assertions. No weakening or timing change. Execute only:
cp /Users/test/work/wave100-topic-k7n8xw6w/worker-11/expected/integrations/patchboard/apps/web/test/helpers/topic-mutation-proof.mjs integrations/patchboard/apps/web/test/helpers/topic-mutation-proof.mjs
Stop. No other commands, tests, builds, dependencies, editing, research, Git or delegation. If copy fails report error.
