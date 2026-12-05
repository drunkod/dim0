# Exact packet wave91-adoption-01
Mechanical executor only; no independent engineering or delegation.
Base: acfb18ad5f572f970501ee3ff4b96aaa82536fd1. Issue: https://github.com/drunkod/dim0/issues/112
Reference documentation: docs/migration/wave89/acceptance.md, docs/migration/wave90/account-switch-acceptance.md.
Original required behavior: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/board/local/use-enable-sync.ts
Relevant existing examples: local-board-adoption-proof.mjs uses an independent Viewer, actual invite/join, a board:read OAuth grant, get_canvas_entity and list_canvas_entities. Existing Wave89 helper uses 3 folders, 4 notes, two lost acknowledgements and two profile restarts.
Architect-authored final bytes preserve all existing journey assertions, add optional disposable Viewer privacy checks before invitation, real independent Viewer browser and read-only MCP after exact replay, stable exact canonical rows, and three layer reloads. New command --narrow-chrome --wave91-independent-adoption --helium selects only this journey; existing Wave89/90 flags are unchanged.
Only authorized destination: integrations/patchboard/apps/web/test/helpers/wave89-multi-root-move-proof.mjs (relative to /Users/test/work/wave91-adoption-f16t_6el/worker-01/output).
Read-only full final artifact: /Users/test/work/wave91-adoption-f16t_6el/worker-01/expected/integrations/patchboard/apps/web/test/helpers/wave89-multi-root-move-proof.mjs
Baseline SHA-256: 5f69f7fa29383f7e8a6506cc9c51ce3013098586b5d70146409b721c8a5097c4
Expected SHA-256: fa3a8bf5713a4c22a897355637976a8ae4aaaa0a9476400b803f90c2f1ad6b86
Make the exact parent directories with mkdir -p and copy the artifact with cp to the relative destination. Normal 0644 mode. No other changes.
Do not modify expected artifacts, manifests, logs, central checkout or other files. Do not design, refactor, research, build, test, install dependencies, change policies, spawn agents, commit, push, merge, or close issues.
If impossible or ambiguous, stop and report the exact issue; no improvisation. Acceptance and all verification are performed centrally.
