# Wave 50 — Global chat, historical widget and mobile drawer

Base: 1a4521442b495a51280279649ace5470e1934a10, candidate PR #206. Follow-up is a separate stacked branch. Ten gpt-6-luna low-reasoning exact-copy packets (22 files) and one typecheck/runner correction executed with verified byte hashes. Server TypeScript, corrected native TypeScript, targeted lint and 14 focused frontend tests passed. One combined local installed Helium rehearsal, --narrow-chrome --wave50-closeout --helium, exited 0. Browser error events were logged with redacted content; they did not fail the functional assertions and have not been independently classified. Hosted Chromium gate uses the same combined journey without --helium.

## #117 Global private conversations

Original /chats and /chats/:id were legacy-auth siblings. The native routes now use verified Jazz session guard and shared workspace. The parent stays mounted across thread selection. Account-keyed model configuration, original message/Markdown/send/copy primitives, URL-selected global transcript, per-thread drafts, versioned user/final appends, rename/delete, and immutable command recovery reuse the existing private Jazz thread service. No board store, tools, selection, implicit board context or provider credential in persisted messages. The journal passes an expected-account header in addition to the existing identity checks, and server rejects a mismatch.

Actual Helium: fresh signed-in owner opens global chat from sidebar, creates a thread through normal composer, switches to another thread while the scripted response is held, and the original thread reaches version 3 with exactly two messages and one provider call. Another global thread and board transcript remain unchanged. Reload and independent fresh passkey sign-in restore exact transcript; independent foreign account cannot open it; rename/delete persist across reload. See evidence/global-chat-result.json.

Scope limitation: baseline global text chat, not all original off-board tools, attachments or historical database import. No real provider inference. Same-tab account switching was not separately exercised; foreign account isolation and separate same-account sign-in passed. Non-Jazz route source retained, but a legacy signed-in backend was not rehearsed. Keep #117 open for complete original global capability review/merged qualification.

## #128 Historical widget

Wave49 actual direct URL failed to mount Rendered. Pinned source traced useHarnessSurfaceFromUrl -> activeNodeSurface -> NodeSurfaceHost auto-close before Jazz snapshot. Use scope-specific hydrated marker (read permission separate from creation), defer canvas-bound panel until hydration, keep missing-widget state on a valid route. Existing WidgetPanel source/iframe rendering reused. Viewer source is read-only; delayed autosave checks active board/folder/surface. No sandbox changes.

Helium: raw synthetic widget committed v1, independently read, cold direct URL opened Rendered, sandbox allow-scripts confirmed, HTML edited in original Code tab, independent MCP read matched v2, owner and Viewer reopened rendered HTML, Viewer source not editable, missing ID showed normal missing state. Typed widget creation remains denied; supported generation decision is separate. See evidence/widget-result.json. No claim of live model or unrestricted HTML authoring.

## #81 Settled drawer

Wave49 transient x=40 at 430 was opening animation. Native EN/RU at 430x756 settled x=0, width=430, right=430. At 1192x756, x=692, width=500, right=1192. Pointer hit on Close verified, settings and Board contents reachable, canonical canvas unchanged. No production layout change. See evidence/compact-assistant-result.json and settled screenshots. Full original/current response action interaction comparison remains open.

## Remaining scope

#57/#59: no authorized OpenAI/OpenRouter key present in process environment; only presence checked. Global home/sidebar and board composer navigation proven, actual provider edit/readback not run. #48 ordinary grouped-folder painted text not newly measured; do not make a speculative rendering change. #49 existing delayed-caption evidence needs designer decision. No issue closure on unmerged follow-up.
