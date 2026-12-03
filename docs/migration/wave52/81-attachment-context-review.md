# #81 — Remaining attachment and context behavior

Pinned original 1bf00bae and Wave51 e40f6f1c. Existing matched local action result is conclusive only for Copy, Notify, Mapify and Schemify; drawer geometry settled EN/RU 430 and desktop.

Original DocAttachButton uses useLocalDocUpload(boardId), disabled unless canParse (signed-in managed access or authorized BYOK Mistral key), busy disables. It picks a PDF, OCRs to Markdown, chunks/persists and rebuilds board index for doc_search. In the actual original local-only run, Attach a PDF was present but disabled (no provider); the same local-only test cannot qualify upload or Q&A. A compatible isolated original signed-in backend with authorized managed parsing or an authorized Mistral key is needed to exercise that exact control. Do not invent a successful parse. Current Jazz attachment in jazz-board-assistant.tsx opens document-upload chrome (closes drawer); gated by canEdit, pending, transforming, not parser availability. Existing Jazz document parser tests are distinct from matched original runtime acceptance. #124 actual raster OCR remains separate.

Original InputBar renders MessageBoardContextChoiceMenu only when !local && enableSelectionContext; its real toggle changes enableMessageBoardContextSelection in chat-store. Local-only profile has MemoryButton and not that toggle. Current Jazz board assistant reads store.getSelection() and passes selectedIds to buildJazzTurnContext, without exposing this original opt-out in the composer. This is a source-observed difference, not a local-only UI regression. Next matched signed-in case: select a note, capture selection in request when enabled, toggle it off and verify next request excludes selection; board context still available; no stored note edits. Restore the original control if that signed-in behavior is required. Do not add a cosmetic toggle that does not alter sent context. Global explicit read-only board attachment and removal already have Wave51 request evidence, not PDF attachment parity.

References:
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/components/chat/doc-attach.tsx
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/components/chat/input-settings/message-board-context.tsx
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/components/chat/input.tsx
https://github.com/drunkod/dim0/blob/e40f6f1c/webui/src/features/agent/jazz/jazz-board-assistant.tsx
https://github.com/drunkod/dim0/blob/e40f6f1c/docs/migration/wave51/evidence/original-actions-result.json
https://github.com/drunkod/dim0/blob/e40f6f1c/docs/migration/wave51/acceptance.md
