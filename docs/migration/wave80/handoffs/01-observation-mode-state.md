# Wave 80 / 01-observation-mode-state
Issues: https://github.com/drunkod/dim0/issues/60
Pinned local baseline 3afaf5b626452ef53d8d3a28e15399e1bff285cc.
Specification: docs/migration/wave80/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave79/contract.md ; docs/migration/wave79/acceptance.md.
M0: compile-time flag strictly VITE_SASHAI_MCP_OBSERVE === "1", default off. Explicit per-mounted board/tab/session local selection, no storage, no network, no permission effects. Scope key exact subject/account/board (thread not part of mode). Pure controller has stable immutable snapshots and synchronous getState/isObserving/change/reset. React subscribes through useSyncExternalStore; no render-time side effect. Busy guard passed by board controller; no mode change while native turn/selection/transform pending. No observer state on mismatch, flag off or reset. Existing restore and account invalidation explicitly reset. No implicit external active status.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-observation-mode.ts output/webui/src/features/agent/jazz/jazz-observation-mode.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-observation-mode.ts output/webui/src/features/agent/jazz/jazz-observation-mode.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-observation-mode.ts
