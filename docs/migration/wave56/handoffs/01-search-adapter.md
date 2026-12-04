# Wave 56 01-search-adapter
Issue: https://github.com/drunkod/dim0/issues/117
Pinned tree: https://github.com/drunkod/dim0/tree/014116677067d44f74a772cf2e19a510b5f55e6e
Prior proof: https://github.com/drunkod/dim0/blob/014116677067d44f74a772cf2e19a510b5f55e6e/docs/migration/wave55/acceptance.md
Add only search_notes to the existing native tool allowlist. It is read-only and uses the same guard(false) before and after the original strict schema/transport. The persisted thread attachment, not a model argument or visible board, determines scope. The model prompt directs pagination, disambiguation and fresh entity read before the existing versioned edit. Existing roles, attachment/version guard, tool arguments, data storage and fetch consent unchanged. Source: https://github.com/drunkod/dim0/blob/014116677067d44f74a772cf2e19a510b5f55e6e/webui/src/features/agent/jazz/board-tools.ts#L114-L121 ; https://github.com/drunkod/dim0/blob/014116677067d44f74a772cf2e19a510b5f55e6e/integrations/patchboard/apps/server/src/canvas-note-search.ts.
The complete replacement files are architect-authored. Execute ONLY these literal commands. No design, edits, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-board-tools.ts output/webui/src/features/agent/jazz/jazz-global-board-tools.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-board-tools.ts output/webui/src/features/agent/jazz/jazz-global-board-tools.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-board-tools.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.ts output/webui/src/features/agent/jazz/jazz-global-turn.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.ts output/webui/src/features/agent/jazz/jazz-global-turn.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.ts
