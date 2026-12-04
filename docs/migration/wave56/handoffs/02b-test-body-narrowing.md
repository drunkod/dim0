# Wave 56 worker 02 correction
Issue: https://github.com/drunkod/dim0/issues/117
The integrator found @typescript-eslint/no-base-to-string at the mocked search transport. The exact replacement narrows the BodyInit union to the serialized string used by the real transport. No behavior changes or independent edits. Execute only the following literal commands, no builds/tests/commits/pushes.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
