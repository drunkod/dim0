# Wave 81 / 06-stable-status-presentation
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/81
Pinned local baseline 7bf8237b35faec72e8136a383c3dea86a9d6d6e4.
Specification: docs/migration/wave81/contract.md. Precedent: https://github.com/drunkod/dim0/issues/60 ; docs/mcp/jazz-assistant-parity-audit.md ; docs/migration/wave80/contract.md ; docs/migration/wave80/acceptance.md.
Extend only the existing selector and board assistant. Observe-only status refreshes must not remount selector button or composer or mutate mode, draft/history/permissions. Keep original not-monitored copy when activity flag off; active count only for fresh active snapshot, recent safe result and fixed safe tool label, unknown on null/unknown, explicit native unready separately. No RU locale edits or alternate translation path. Poll only exact live board scope/role while observing. No new overlay or status in embedded mode (documented narrower first slice).
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx output/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx output/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-observation-mode-selector.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-external-activity-status.test.tsx output/webui/src/features/agent/jazz/jazz-external-activity-status.test.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-external-activity-status.test.tsx output/webui/src/features/agent/jazz/jazz-external-activity-status.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-external-activity-status.test.tsx
