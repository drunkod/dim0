# #134 — account deletion ownership and recovery contract

## Source boundary

Original [DELETE /users](https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/users.py#L460-L468) → UserStore.delete_user(hard_delete=True) → [DELETE FROM users WHERE uid=$1](https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/store/postgres/user.py#L218). [Original SQL](https://github.com/vcmf/dim0/blob/1bf00bae/build/schema.sql#L30) cascades graph_user, private chats, transcripts, billing and account tokens; graphs have no owner field, graph ownership lives in graph_user. The hard delete does not define a safe explicit disposition for graphs or creator-bound share links (the latter FK does not cascade). Jazz boards have a single ownerId; silently deleting/transferring a shared board would be a new irreversible product rule.

Use [existing owner-only board deletion](https://github.com/drunkod/dim0/blob/b25962ca/integrations/patchboard/apps/server/src/board-deletion.ts) and [grant write drain](https://github.com/drunkod/dim0/blob/b25962ca/integrations/patchboard/apps/server/src/account-adapters/grant-write-drain.ts) rather than inventing new storage or changing ownership. ACC-043 is still fail-closed.

| Record | Disposition for bounded cleanup |
| --- | --- |
| Owned boards, any visibility/membership | Block account cleanup until explicitly deleted using existing board delete or approved owner transfer. Never automatically delete or transfer; no existing general transfer route. |
| Owned/created workspaces or owner-set references | Block even dormant ancestry; resolve explicitly. Do not remove owner rows silently. |
| Another owner's boards, member role | Remove only A's board/base/workspace membership rows and ephemeral cursor; preserve B's board, independent rows, roles, content, shared applet state, documents/assets, connectors, and all independent chats. |
| Invitations | Remove targeted invitations naming A, not reusable links for someone else's board. Owned-board invitations handled by explicit board deletion; original creator attribution may require review. |
| Account-private data | Delete A-only topicSubscriptions/receipts, newsletterIssues/receipts, assistantChatThreads/messages/receipts, assistantMemoryBuckets/receipts, accountPreferences/receipts/activity, and accountBillingStates only after payment ownership cleared. Do not scan by content or match other actors. |
| Billing | Active/trialing/past_due paid row blocks. Scheduled expiry alone does not establish Stripe cancellation. Provider reconciliation required. |
| Shared author/history | Do not delete A-authored notes, assets, comments, proposals, version snapshots, board operation receipts on B boards; they are shared board history. Retain immutable IDs/attribution, separate pseudonymization/retention policy required. Do not claim physical erasure from append-only Jazz history/backups. |
| Better Auth and OAuth/MCP | Identity store owns credentials. Bind trusted fresh verified passkey session and exact expected mapped account, explicit DELETE_ACCOUNT confirmation, durable request. Fence all entry points and drain existing work before private cleanup. Revoke A grants with existing receipt ledger; invalidate A sessions; preserve B. Auth user/passkeys/OAuth artifacts must be finalized through verified installed provider API after durable Jazz receipt; not yet enabled. |
| Device-local copies | Do not delete arbitrary device files or another account's data. Clear matching signed-out session/local identity on future production finalization, with explicit policy for offline partitions. |

## Staged implementation

1. Read-only preflight endpoint requires current mapped account + expected-account header; returns counts/blockers only, no record content or foreign account lookup. mutation_available=false.
2. Internal unmounted identity admission/drain adapter and Jazz private cleanup transaction. The first call needs a trusted reauthentication port (fresh passkey proof must be server-generated); retry uses exact persisted intent. **No production destructive route or ACC-043 activation.** The fixture exercises real disposable Jazz and SQLite grant/session rows, not a live Better Auth passkey deletion.
3. Production blockers: verified Better Auth reauthentication and identity deletion API, subject fence across new HTTP/MCP/OAuth/Jazz/SSE admissions and existing in-flight writes, job recovery with no surviving end-user session, and retained-history/pseudonymization/provider cancellation policy. Do not report account deletion complete merely because private rows or sessions were removed.
