# Wave 80 / 03-accessible-mode-selector
Issues: https://github.com/drunkod/dim0/issues/60
Pinned local baseline 3afaf5b626452ef53d8d3a28e15399e1bff285cc.
Specification: docs/migration/wave80/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave79/contract.md ; docs/migration/wave79/acceptance.md.
Add small reusable button in existing assistant frame (no competing overlay). Explicit Observe external MCP / Return to assistant label, aria-pressed, stable button for keyboard focus, disabled while busy, visible status (role=status) only says activity not monitored/unknown, independent unavailable native chat text for no model. Responsive flex-wrap and small text, no claim of external activity. Optional compact frame props default off and preserve original non-native caller behavior. Textarea readOnly when observation mode to keep selection/focus, but submit handlers remain the actual guard.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx output/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx output/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx
/bin/mkdir -p output/webui/src/features/board/components/flow/floating-assistant
/bin/cp expected/webui/src/features/board/components/flow/floating-assistant/floating-island-view.tsx output/webui/src/features/board/components/flow/floating-assistant/floating-island-view.tsx
/usr/bin/cmp expected/webui/src/features/board/components/flow/floating-assistant/floating-island-view.tsx output/webui/src/features/board/components/flow/floating-assistant/floating-island-view.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/components/flow/floating-assistant/floating-island-view.tsx
