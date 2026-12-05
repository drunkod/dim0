# Current standard-profile native/MCP parity inventory

Baseline: [bd7aff63](https://github.com/drunkod/dim0/commit/bd7aff63fe1e939ad29f0b6f4763d9bbc6704079), verified main after #227. Tracking [#57](https://github.com/drunkod/dim0/issues/57) and [#59](https://github.com/drunkod/dim0/issues/59). This source inventory is extracted from the pinned [native-assistant discovery fixture](https://github.com/drunkod/dim0/blob/bd7aff63/integrations/patchboard/apps/web/test/helpers/native-assistant-proof.mjs#L39-L47); checked every native name in [board-tools.ts](https://github.com/drunkod/dim0/blob/bd7aff63/webui/src/features/agent/jazz/board-tools.ts) and every MCP peer in [private-mcp.ts](https://github.com/drunkod/dim0/blob/bd7aff63/integrations/patchboard/apps/server/src/private-mcp.ts). It describes the standard writable board profile, not all grants, feature flags or a fresh runtime discovery. The fixture checks the native tool names and external reverse inventory. Prior scripted-provider and independent OAuth MCP browser acceptance exists in the repository; no new model call or browser rerun was performed for this inventory.

| Native tool | MCP peer |
| --- | --- |
| create_answer_diagram | create_answer_diagram |
| write_canvas_artifact | write_canvas_artifact |
| format_canvas_entity | format_canvas_entity |
| doc_search | doc_search |
| write_document | write_document |
| learn_generate_applet | learn_generate_applet |
| learn_generate_diagram | learn_generate_diagram |
| learn_generate_html_widget | learn_generate_html_widget |
| arrange_notes | arrange_notes |
| group_canvas_entities | group_canvas_entities |
| link_notes | link_notes |
| delete_canvas_entity | delete_canvas_entity |
| delete_sheet_subtree | delete_sheet_subtree |
| move_canvas_entities | move_canvas_entities |
| create_folder | create_folder |
| create_sheet_child | create_sheet_child |
| navigate | navigate |
| search_notes | search_notes |
| get_applet_state | get_applet_state |
| update_applet_state | update_applet_state |
| list_canvas_entities | list_canvas_entities |
| get_canvas_entity | get_canvas_entity |
| write_note | write_note |
| edit_note | patch_canvas_entity |
| restore_latest_note_revision | restore_latest_note_revision |
| get_board_title | get_board_title |
| rename_board_title | rename_board_title |

Exactly 27 paired entries; native edit_note maps to MCP patch_canvas_entity. Shared authoritative Jazz operations and scoped REST/MCP adapters, not identical prompts or transport. list_boards is mapped context, not an extra direct peer. Five explicitly tracked raw/legacy MCP-only names: canvas_generation, create_canvas_entity, create_note, read_board, update_canvas_entity. Do not infer five missing native features from reverse names; determine whether their logical outcomes already have typed equivalents or need a reviewed boundary.

Evidence: [native fixture](https://github.com/drunkod/dim0/blob/bd7aff63/integrations/patchboard/apps/web/test/helpers/native-assistant-proof.mjs), [Wave92 document/citation and paired discovery](https://github.com/drunkod/dim0/blob/bd7aff63/docs/migration/wave92/acceptance.md), [Wave93](https://github.com/drunkod/dim0/blob/bd7aff63/docs/migration/wave93/acceptance.md), [Wave96](https://github.com/drunkod/dim0/blob/bd7aff63/docs/migration/wave96/acceptance.md), [Wave101 cross-adapter restore replay](https://github.com/drunkod/dim0/blob/bd7aff63/docs/migration/wave101/acceptance.md). [Other profiles and private/service tools](conditional-parity-inventory.md) remain separate. [Live-provider acceptance](live-provider-acceptance.md) and full manual UI/all-profile inventory still outstanding. Do not mark the umbrella issue complete merely because the standard map is accounted for.
