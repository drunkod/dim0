# #128 — Original legacy widget authoring boundary

Original 1bf00bae: engine/skills.ts requires learn_generate_html_widget before raw HTML; prompts/skills/html-widget.md uses write_note(content=...,note_type="widget",label=...). Original engine/tools.ts writeNote accepts content/label/note_type/note_id, rejects frozen mini-app, validates applet source, and uses the board mutator. It does not impose an HTML grammar. WidgetPanel and WidgetIframe render HTML via Blob URL with sandbox="allow-scripts" and no-referrer. This is historical executable HTML, not the declarative applet contract.

Current 5890fca9: learn_generate_html_widget is a paired guidance tool; typedNoteTypes derives from canvas-note-templates.json (rectangle/text/sheet/.../slide/applet etc.; widget absent). Native write_note schema in jazz/board-tools.ts mirrors typed creation. Raw create_canvas_entity already accepts a historical widget payload. Wave50 proves direct reopen, exact source edit/version, independent Viewer read and original iframe sandbox. Do not silently map widget to rectangle or applet; preserve existing raw records.

Smallest proposed supported contract: explicit note_type="widget" only, source as complete bounded string (same 16,000-character typed note envelope), label/placement/id, existing canonical createCanvasEntity service with board role, unique ID and placement validators, and current WidgetPanel renderer. Need a product decision whether to restore original arbitrary raw HTML (including its script/resource behavior), or retain legacy read/edit and guide new authoring to declarative applet. The latter is not full original authoring parity. No new tool registration, no iframe relaxation, no arbitrary code execution expansion in this wave. If authorized, add one canonical widget template and mirror the enum in both entrypoints, test real create through native and MCP, malformed/bounded input and Viewer denial, exact ID/body/reload. Keep issue open until decided and qualified.

Source: https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/agent/engine/tools.ts
https://github.com/vcmf/dim0/blob/1bf00bae/webui/src/features/agent/prompts/skills/html-widget.md
https://github.com/drunkod/dim0/blob/5890fca9/integrations/patchboard/apps/server/src/canvas-note-create.ts
https://github.com/drunkod/dim0/blob/5890fca9/docs/migration/wave50/evidence/widget-result.json
