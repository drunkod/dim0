# Issue #81 — signed-in assistant full-chat comparison

Status: source discrepancy identified; matched original signed-in runtime not verified.

## Pinned comparison
- [Issue #81](https://github.com/drunkod/dim0/issues/81)
- [Wave 53 acceptance](https://github.com/drunkod/dim0/blob/00aa36d55cd69892e35bcc19278f4bb7bc1470f4/docs/migration/wave53/acceptance.md)
- [Original copilot sheet](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/board/components/flow/copilot-sheet.tsx#L48-L56)
- [Jazz board assistant](https://github.com/drunkod/dim0/blob/00aa36d55cd69892e35bcc19278f4bb7bc1470f4/webui/src/features/agent/jazz/jazz-board-assistant.tsx#L639-L657)
- [Shared copilot sheet frame](https://github.com/drunkod/dim0/blob/00aa36d55cd69892e35bcc19278f4bb7bc1470f4/webui/src/features/board/components/flow/copilot-sheet.tsx#L89-L97)
- [Current chat route](https://github.com/drunkod/dim0/blob/00aa36d55cd69892e35bcc19278f4bb7bc1470f4/webui/src/routes/index.ts#L210)

## Source findings
The original drawer exposes Open full chat view and invokes onOpenFullChat(currentChatId). The original board view supplies navigation to /chats/$id. The Jazz floating composer and answer card both open the drawer using setOpen(true). JazzBoardAssistant does not supply onOpenFullChat to CopilotSheetFrame, which conditionally renders the full-page action only when the callback exists. The owning seam is JazzBoardAssistant → CopilotSheetFrame, not a cosmetic layout difference. The current chat route uses JazzGlobalChatScreen; a board-scoped conversation ID must not simply be substituted into that global route.

## Required acceptance
Use a clean disposable original signed-in environment and the same Jazz fixture. Submit one scripted answer from the board composer, open its answer card, open full chat, and compare the selected conversation, messages, board scope and back navigation. Do not equate opening the drawer with opening the original full-page chat. Restore the route only after the board-scoped thread contract is confirmed. Wave 53 already qualified selection-context switching; do not duplicate that claim.

Original source checkout was clean at 1bf00bae. A configured original signed-in service was not established in this pass. Presence-only checks of the named provider/database environment variables found none; no secrets or credential stores were inspected. No matched runtime pass, production code change, or issue closure is asserted.
