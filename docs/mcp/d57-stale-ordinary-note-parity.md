# #57 — stale ordinary note edit outcome

Pinned base 36081dbe808b05fa7655e3419fc08d0b04a5f3dc.
[Issue #57](https://github.com/drunkod/dim0/issues/57);
[paired inventory](https://github.com/drunkod/dim0/blob/36081dbe808b05fa7655e3419fc08d0b04a5f3dc/docs/mcp/current-parity-inventory.md);
[existing stale move mapping](https://github.com/drunkod/dim0/blob/36081dbe808b05fa7655e3419fc08d0b04a5f3dc/webui/src/features/agent/jazz/board-tools.test.ts);
[#272 mini-app delivery](https://github.com/drunkod/dim0/pull/272).

The canonical patch service rejects stale expectedVersion. OAuth MCP patch_canvas_entity returns VERSION_CONFLICT; the native patch REST adapter retains HTTP 409 with "Canvas version conflict", which is also consumed by #113 offline recovery. Before this change native edit_note throws to the agent loop, resulting in tool_error with the generic transient retry guidance. For the ordinary title/body-only edit (no source or ancestry), expose the exact canonical VERSION_CONFLICT as a deliberate rejection, not a transient crash. No automatic retry, request-ID substitution, CAS rebase, extra read/write, or change to the server wire contract. The model may read the current entity and decide a new operation. Other errors and applet/mini-app or ancestry-bound edits remain unchanged.

Acceptance: focused native agent-loop test with actual adapter decoding, exact one POST and unchanged wire; negative tests preserve uncertainty and nonstale failures. The separate installed Helium rehearsal uses the actual typed native composer plus consented MCP writer/read-only Viewer and scripted model transport; v1-to-v2 advance is setup, both stale attempts reject, canonical v2 remains unchanged across restart. The independent browser run must produce its own PASS evidence before claiming installed runtime parity.
