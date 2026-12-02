# Canonical private assistant chat threads

This slice defines a server-only Jazz service. Session middleware must pass its verified canonical account UUID as `accountId`; request bodies never supply authority. Board scoped operations use the canonical board UUID as `scopeKey` and check current board access in the same transaction before reading thread data, checking receipts, or writing. Global threads use the literal `global`. Delete permits the verified account owner to remove its own thread after board access has been revoked.

## Service API

`createAssistantThread(db, accountId, { threadId, scopeKey, label, requestId })` creates a thread at version 1. `threadId` is a caller generated UUID and globally unique, including across tombstones. Labels are limited to 120 characters.

`listAssistantThreads(db, accountId, scopeKey, offset?, limit?)` returns `{ threads, nextOffset }`, with stable updated-time/ID ordering and at most 100 records per page. Deleted threads are omitted.

`readAssistantThread(db, accountId, threadId)` returns `{ thread, messages }` in immutable insertion order. Missing or foreign-account IDs return `THREAD_NOT_FOUND`; a deleted thread returns its tombstone metadata and an empty message list.

`mutateAssistantThread(db, accountId, { threadId, expectedVersion, requestId, change })` accepts one of:

```ts
{ kind: "merge", messages: ChatMessage[] } // 1–32 messages
{ kind: "rename", label: string }
{ kind: "delete" }
```

It returns `{ thread, replayed }`. `AssistantThreadConflict.code` identifies `STALE_STATE`, `REQUEST_ID_CONFLICT`, `RECEIPT_STALE`, `THREAD_ID_CONFLICT`, or `COMMIT_OUTCOME_UNKNOWN`. A timeout is an unknown commit outcome: retry only the exact command using the same request ID. Exact receipt replay is valid only while its committed version is current. No command replaces a transcript wholesale.

Message IDs must be UUIDs. Roles are `user` or `assistant`; `content` contains only `markdown`; `chatUid` must equal the canonical thread UUID; `properties` may contain only JSON `context` and `reasoning` values. Arbitrary top-level fields, attachments, provider keys, and non-JSON values are rejected. Each serialized message is limited to 64 KiB, a batch to 32 messages, a transcript to 500 messages and 2 MiB. Exceeding any bound is an explicit error. Message rows use deterministic IDs derived from `assistant-chat-message`, account UUID, thread UUID, and message UUID. Message order is allocated on first insert; later updates preserve its order and role.

All three tables require private permissions denying direct client operations. Schema generation, permission updates, shared route wiring, and session integration are owned by the integrator.

## Compatibility and deferred work

Existing browser transcripts remain under their exact v1 key (`subjectId`, `accountId`, `boardId`) until an explicit import is designed. New explicit frontend thread scopes use a v2 key with all four escaped components; summary checkpoints and message IDs must continue to be keyed from that exact thread key. This service does not import, migrate, or delete v1 transcripts.

Private backup/export and client sync/wiring remain deferred. The server service is the canonical per-account store; no shared-board transcript payload is introduced.
