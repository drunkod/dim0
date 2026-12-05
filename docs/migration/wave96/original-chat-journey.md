# Original-side signed-in chat journey: exact checkpoint specification

Issue [#81](https://github.com/drunkod/dim0/issues/81). Baseline [vcmf/dim0@1bf00bae37bf06234271b6e16e014f2395b3d335](https://github.com/vcmf/dim0/tree/1bf00bae37bf06234271b6e16e014f2395b3d335). Source is verified from the pinned archive with CodeGraph onOpenFullChat, ChatScreen and syncBoardUrl. Runtime is NOT yet established. This file is the acceptance protocol, not a claimed browser execution.

## Admission

Run original documented databases (Postgres, Qdrant, Redis), backend and frontend only in a fresh isolated environment. Original compose assigns fixed container_name and host ports: a unique Compose project name alone is insufficient. Use a disposable service environment with no existing profiles/volumes and authorized test-only configuration; do not reuse real credentials or weaken verified-auth routes. Record exact original commit and service availability; stop if preflight fails. Create a fresh account through the real original auth flow and a synced board. Never substitute local-only route for signed-in proof. Use a controlled model fixture only if its actual transport is traced and the fixture does not mock board/chat persistence; label synthetic responses.

## Checkpoints

1. On the signed-in original board B, create two distinguishable conversations A and C using the original composer/history. Complete the first with sentinel Original-first, then create the second with sentinel Original-second. Read the actual persisted chat IDs and graph association, and record message IDs/body via the original authorized chat read path. Verify A and C are different, both tied to B. Stop if provider or backend cannot complete the turns.
2. Select C in original HistoryList, capture actual URL/current_chat_id and selected messages. Submit a controlled second-conversation prompt from FloatingAssistant. Wait for persisted completed answer, not streaming partial.
3. In the answer card containing the second sentinel, press Open full chat; expect original nonmodal CopilotSheet (Board Assistant), same C and B, no A sentinel in active transcript. Record URL and original stored chat IDs/messages, and zero newly created conversations.
4. In CopilotSheet press Open full chat view; expect /chats/C?board_id=B from BoardView callback. ChatScreen passes chatId C and initialBoardId B. Confirm active transcript contains C, not A. Reload and verify persisted transcript and association; no extra conversation.
5. Submit one follow-up to C. Wait for completed composer and persisted response. Assert exactly one new user/assistant pair for C and A unchanged; record IDs.
6. Use browser Back to original board (do not assume original has Jazz's Back to board button). Record actual route/query, selected conversation, open/closed drawer state and original return destination. If C is not selected record behavior honestly, not a forced pass. Reopen C via original history if needed to verify persisted follow-up. Record all checkpoints as unverified when original signed-in runtime unavailable.

## Source anchors

- [BoardView](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/board/components/board-view.tsx#L53-L92) shares current_chat_id and navigates to /chats/$id with board_id.
- [AnswerCard](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/board/components/flow/floating-assistant/answer-card.tsx#L83-L99) opens drawer through onOpenFullSheet.
- [CopilotSheet](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/board/components/flow/copilot-sheet.tsx#L48-L84) exposes full-chat action and passes board/current chat to Chat.
- [ChatScreen](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/screens/chat-screen.tsx) resolves route chat/board; [Chat view](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/components/chat-view.tsx#L198-L270) reads scoped history and synchronizes board query.
- [Protected original routes](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/routes/index.ts#L151-L188) use requireVerifiedAuth. No authentication bypass is allowed.

Return status: source verified only. No signed-in original thread IDs, messages or browser return observations exist yet.
