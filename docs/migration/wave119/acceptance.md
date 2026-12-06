# Wave 119 - preserve two private local conversations during Enable Sync

Pinned parent: 95f9476f912fedeb4365b845c91fa23ae79fd260 (#244). Release ancestry: #241 -> #242 -> #243 -> #244 -> this candidate. #239 and #240 merged after full hosted checks and tree-equality verification.

## Contract and implementation

[#112](https://github.com/drunkod/dim0/issues/112), [#110](https://github.com/drunkod/dim0/issues/110), [#124](https://github.com/drunkod/dim0/issues/124), [Wave 118](../wave118/acceptance.md) and [Wave 117](../wave117/acceptance.md) are the implementation references.

- Preserve the exact absent/single-object Wave118 wire contract and fingerprint, without rewriting persisted commands or receipts. Only exactly two nonempty completed conversations use the transcript array. Canonical lowercase normalized UUID ascending ASCII order makes the pair deterministic. Reject duplicate or alias normalized IDs, reversed/noncanonical arrays, singleton arrays, third conversation, unsupported formats and malformed messages; keep the original device records. Bound the total to 500 completed alternating user/assistant messages across the pair, with the original 2 MiB aggregate board adoption size limit. Per-thread message IDs remain original and may coincide across distinct threads. Preserve label, timestamps, text, context, reasoning and message order.
- Capture both conversations with canvas and documents in one existing local storage transaction. Include the pair unchanged in the frozen command, receipt fingerprint, reconciliation and final local registry CAS. Changes to either thread block cutover, leaving both transcripts recoverable. The old object wire format remains for one conversation and no transcript field for zero.
- Stage both private threads and messages in the existing board adoption transaction; no independent thread-create calls or intermediate commit. A collision on the second thread rejects the complete transaction. Reuse the canonical message validator and per-thread row ID derivation. Keep owner-only reads and ordinary canonical follow-up. Verify the full expected account/board thread inventory and exact versions, labels, timestamps and ordered content on the receipt-bound route and tail reconciliation. Single-conversation verifier still returns threadId; pair returns canonical ordered threadIds. Missing or changed second thread blocks final verification. No distributed transaction claim for server verification versus local flip.
- Existing PDF/no-conversation promotion, account privacy and no legacy storage fallback remain intact. No new schema tables.

## Qualification

- Ten initial exact-byte GPT-6-Luna-low packets plus 0 corrective packets; 16 unique worker output paths. [Specifications](handoffs/) and [SHA-256 verification](verification.json).
- Frontend 182/182 focused tests across 12 files; 20 transcript-adoption tests include 11 new pair tests. Both memory and actual IndexedDB: normalized ordering, aliases, aggregate bounds, late append to each thread and original data retained, stable reopen and single/no-transcript regressions. Real Jazz/server 30/30, with unchanged Wave118 single-object replay regression, second-thread collision atomicity, full board/thread/message/receipt inventory equality after reopen and replay, independent privacy, isolated second-thread mutation, changed/missing second-thread rejection.
- Server and final app TypeScript, targeted lint and diff check passed. The initial app typecheck ran before the updated test packet was integrated; its old single-object property access was expectedly incompatible with the new union. Final integrated typecheck passed. No test disabled.
- The installed Helium rehearsal passed the complete two-conversation journey, including actual local doc_search with page 2, actual New Chat menu and second isolated text conversation, both original transcripts retained, exact retry after lost acknowledgement, two original private canonical threads, two follow-up mutations only to the second-created conversation (version 3, four messages), first-created conversation unchanged (version 1, two messages), fresh owner profile readback and reload of both, independent Viewer privacy denial of both, MCP PDF citation parity, independent persisted Jazz database read and zero unexpected legacy requests. Transient canonical 500 responses during deliberate backend-offline inspection, if present, are not a claim of uninterrupted service.

### Actual installed attempts

- helium: exit 0; WAVE119_TWO_CONVERSATION_ADOPTION_PASS {"boardId":"10831a72-6abc-49e2-bea2-289cc6f1363c","threadIds":["dbcc07fb-17dc-4eac-be42-c52efe6b1cb8","fc8c2920-4cf4-4dd5-b460-8be02872c15f"],"originalMessages":4,"canonicalMessages":6,"firstThreadVersion":1,"secondThreadVersion":3,"exactReplay":true,"ownerOnly":true}; WAVE119_AUTHORITY_PASS

[Machine-readable evidence](acceptance-results.json).

## Remaining gates

The feature remains intentionally bounded to two supported completed local text conversations and the existing aggregate size budget. More than two, unsupported records or late edits leave local data intact and block cutover; no arbitrary multi-chat adoption claim. Live Mistral OCR is blocked by missing configuration; the installed proof uses controlled OCR and scripted models, not live inference. [OCR readiness](live-ocr-readiness.md). Broader #112, #110 and #124 requirements remain open. Hosted checks on the stacked candidate must qualify before merge.
