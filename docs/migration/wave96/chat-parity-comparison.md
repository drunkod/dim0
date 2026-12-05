# Board full-chat parity: source comparison and acceptance mapping

Pinned original: [1bf00bae](https://github.com/vcmf/dim0/tree/1bf00bae37bf06234271b6e16e014f2395b3d335). Jazz comparison base: [0ee03daf](https://github.com/drunkod/dim0/tree/0ee03dafb5d65bb2d10846abd8c22776d0100221). Issue [#81](https://github.com/drunkod/dim0/issues/81). See original journey protocol and preflight output. Original runtime is unverified; this is a source comparison plus mapped existing Wave93 acceptance, not matched signed-in proof.

| Checkpoint | Original implementation | Jazz implementation / Wave93 evidence | Original runtime |
| --- | --- | --- | --- |
| Select second conversation | Chat.handleSelectChat, syncBoardUrl writes current_chat_id; BoardView passes it to floating and sheet | JazzBoardAssistant account/board-scoped selectedThread, scoped thread list/read; two distinct sentinel threads and first unchanged | Unverified |
| Answer to drawer | AnswerCard.onOpenFullSheet; BoardView controls CopilotSheet | Existing Jazz answer-card Open full chat opens same controller drawer; answerCardToDrawer | Unverified |
| Full page | CopilotSheet.onOpenFullChat(currentChatId); BoardView navigates /chats/$id?board_id=B; ChatScreen uses id and initialBoardId | /boards/B/chats/C selects same scoped controller through boardChatThreadFromPath and JazzBoardChatPageFrame; fullPage, directRoute, wrongBoardDenied | Unverified |
| Reload without writes | ChatScreen/Chat resolve authenticated route and history | Wave93 reload preserves authoritative thread snapshot, no additional threads and no opening writes | Unverified |
| Follow-up | ChatProvider and Chat InputBar use chatId/attachedBoardId | Existing board assistant submit, waits for committed message, exactly one user/assistant pair; sameThreadContinuation, firstThreadUnchanged | Unverified |
| Return | Original BoardView -> full route pushes route; browser Back returns previous route; actual selected ID/return state unobserved | closeFullChat navigates board with current_chat_id; backPreserved and same transcript; no mutation | Unverified |

## Differences and decision

The full-page route and container differ intentionally to avoid switching Jazz board context into a separate global-chat controller. Original drawer is nonmodal. Jazz full-page frame keeps the board canvas mounted but inert while full view is active; explicit Back to board and route-scope rejection are additional safeguards. URL equality is not required for functional parity; compare same selected thread, canonical messages, board association and observed return state. Do not remove Jazz scope/identity guards or restore legacy storage just to reproduce URL syntax.

Wave93 already passed all listed Jazz checkpoints using installed Helium with scripted inference. Since Wave95 changed auth initialization and Wave96 adds journal changes, rerun the existing isolated --wave93-full-chat journey on the integrated candidate if environment permits; preserve its original assertions. A passing Jazz rerun cannot turn original unverified cells into passes. No live model or original runtime claim is made. Record current run separately in Wave96 acceptance evidence.

Source: [JazzBoardAssistant](https://github.com/drunkod/dim0/blob/0ee03daf/webui/src/features/agent/jazz/jazz-board-assistant.tsx), [board chat route](https://github.com/drunkod/dim0/blob/0ee03daf/webui/src/features/agent/jazz/jazz-board-chat-route.ts), [Wave93 proof](https://github.com/drunkod/dim0/blob/0ee03daf/integrations/patchboard/apps/web/test/helpers/wave93-board-full-chat-proof.mjs), [Wave93 acceptance](../wave93/acceptance.md).
