# Wave 80 / 05-component-regressions
Issues: https://github.com/drunkod/dim0/issues/60
Pinned local baseline 3afaf5b626452ef53d8d3a28e15399e1bff285cc.
Specification: docs/migration/wave80/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave79/contract.md ; docs/migration/wave79/acceptance.md.
Test actual JazzBoardAssistant with narrowly mocked account/canvas/transcript/provider boundaries and real compact composer plus drawer form (mock sheet frame only). Existing history read via legacy fixture; test flag off no mode chrome, ordinary send reaches model resolver. Flag on defaults embedded; enter by real selector, retain text and history, readOnly compact and drawer, disabled buttons, dispatch actual keyboard and form events, zero model resolver calls. Force stale-event paths only in disposable component via DOM events, never bypass provider controls. Return preserves draft and normal resolver path. Pure controller tests exact scope, busy refusal, reset and no persisted mode, separate tabs. Real manual canvas acceptance is browser worker; unit test confirms board canEdit unchanged, manual permissions not affected.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-observation-mode.test.ts output/webui/src/features/agent/jazz/jazz-observation-mode.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-observation-mode.test.ts output/webui/src/features/agent/jazz/jazz-observation-mode.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-observation-mode.test.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-board-observation.test.tsx output/webui/src/features/agent/jazz/jazz-board-observation.test.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-board-observation.test.tsx output/webui/src/features/agent/jazz/jazz-board-observation.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-board-observation.test.tsx
