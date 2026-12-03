# #117 — Criterion-by-criterion closure review (Wave 52)

Reviewed original 1bf00bae, merged 73b323ab, and candidate e40f6f1c (#207/#208).
- Multiple private threads per board, versioned commands, role-scoped access, restore/rename/delete: already supported by merged native board thread service. Wave50 global routes extend this to separate account-global scope; Wave50 local Helium proves create, switch during held answer, rename/delete, reload and independent fresh sign-in restores transcript; separate board thread unchanged.
- Wave51 explicit board attachment: no implicit board data in plain global request; after attachment only bounded 12-node text snapshot; removal excludes original context from next request; no board writes. Original attachedBoardId is passed to createChatAsync as boardId, not merely transient context. Current global attachment is URL-scoped, read-only and not persisted as a thread board association. **Named missing workflow:** reopen an explicitly board-associated global chat from the conversation list/second device, retain that association, and use authorized board tools where original board-linked chat allowed them. Do not silently attach the last board or grant write to a viewer. The existing private board thread and the global read-only attachment are useful but not equivalent.
- Original local submit resolves configured web search, fetch, preview, code and indexed documents; global candidate exposes only configured fetch. Original signed-in remote path uses attached board/settingsBoardId and optional messageContext. Do not transplant the local board-only tool list wholesale into global scope. Separate configured off-board search/code and board-linked document retrieval still require trace and explicit availability/consent. Historical global transcript migration is a clean-start scope exception only if recorded by product.
- Per-thread draft: Wave50/51 preserves in-memory drafts across thread changes; Wave51 actual same browser-context session replacement in sibling tab while original tab mounted, real unsent draft and held response never visible to B, B denied A thread, reauthenticated A's transcript equals committed pre-release state. Late response was **discarded**, not recovered or committed. Unsent draft persistence through a full reload not established; distinguish durable committed transcript and journaled commands from uncommitted input.
- Tool traces: Wave51 controlled fetch deny zero, allow one, durable result; no live provider call.
- Original online backend not run; original local-only mode unchanged by global migration.
Recommendation: keep #117 open for the named board-association workflow and hosted merge qualification. #207 and #208 are draft dependencies, not merged evidence. Do not block fresh data on historical import unless scope is changed. Do not claim all original attachment types or off-board tools supported.

References:
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/hooks/use-submit-prompt.ts
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/components/chat/input.tsx
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/local/use-local-submit-prompt.ts
https://github.com/drunkod/dim0/blob/e40f6f1c/docs/migration/wave50/acceptance.md
https://github.com/drunkod/dim0/blob/e40f6f1c/docs/migration/wave51/acceptance.md
https://github.com/drunkod/dim0/blob/e40f6f1c/docs/migration/wave51/evidence/global-result.json
