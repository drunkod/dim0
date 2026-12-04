# Wave 55 01-board-tool-adapter
Issue: https://github.com/drunkod/dim0/issues/117
Pinned baseline: https://github.com/drunkod/dim0/tree/ea25d9246a8b974e9842b752ff5875ccc4d137ab
Prior acceptance: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/docs/migration/wave54/acceptance.md
Original submit: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/hooks/use-submit-prompt.ts
Shared tools: https://github.com/drunkod/dim0/blob/ea25d9246a8b974e9842b752ff5875ccc4d137ab/webui/src/features/agent/jazz/board-tools.ts
Select the existing get_canvas_entity and edit_note, no additional tools. Owner/editor/admin have write discovery; viewer/agent have read only per canvasBoardRole. Guard before dispatch and after response. Existing versioned patch and validated tool schemas are unchanged. The edit_note contract includes its existing validated applet_source mode; this wave proves only ordinary note editing.
The complete replacement files are authored by the architect. Execute only the following literal commands and stop. No independent editing, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-board-tools.ts output/webui/src/features/agent/jazz/jazz-global-board-tools.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-board-tools.ts output/webui/src/features/agent/jazz/jazz-global-board-tools.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-board-tools.ts
