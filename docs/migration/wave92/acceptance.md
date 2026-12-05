# Wave 92 — bounded mixed offline sequence and atomic adoption
Base revision: `00aa36d55cd69892e35bcc19278f4bb7bc1470f4`. Local continuation of Wave 91; not a full issue closure or full integration-suite qualification.

## Exact Typewriter contract
Ten staged gpt-6-luna low executors copied architect-authored final bytes from pinned per-file packets. All ten exited 0; 16 unique files passed exact output inventory, mode, baseline and SHA-256 verification. Two corrective executors (five file replacements) also passed. See [handoffs](handoffs/) and [verification](evidence/worker-verification.json). The orchestrator performed all compilation, tests and integration.

## #113 — mixed offline drafts
[Issue #113](https://github.com/drunkod/dim0/issues/113); [Wave 89 evidence](../wave89/); [Wave 90 evidence](../wave90/).

- Admit one ordinary root-note title-bearing save plus one position-only move in either order. Both requests are immutable and subject/account/board scoped. The position must have explicit boundPosition provenance; mixedAfter points to the exact predecessor request. Legacy standalone geometry and text-only sequences (up to 32 entries) remain supported.
- Capture the displayed queue at editor open. Require exact persisted predecessors, consecutive versions and current identity/role. Reject stale, hidden, reviewed, malformed, third mixed and ineligible geometry combinations without mutating the queue. Preserve typed input on refusal.
- Replay one head at a time; lost response retries the original request and receipt, then dispatches the successor only after acknowledgement. No automatic rebase. Mixed conflict review loads current Jazz fields and compares the exact uncommitted suffix. Cancel does not write; Keep current atomically removes the exact reviewed suffix after fresh verification. Mixed Apply draft is disabled. Body-only mixtures, resize mixtures and longer mixed sequences remain outside this increment.
- First focused run: 289 pass, 2 fail, 1 pre-existing skip. The two original title-chain tests found ambiguity when a record had a position-shaped payload and subject ID but no explicit position provenance. Correction 01 adds boundPosition and rejects missing/malformed provenance. Final focused run: 291 pass, 0 fail, 1 pre-existing skip, 23 files; all 16 new mixed tests passed. Includes memory and actual IndexedDB reopen.
- Installed Helium passed both orders: versions 1,2,3; two durable IDs; three actual dispatches (one lost acknowledgement then exact replay); two profile restarts; empty journal; zero offline or unexpected writes. Wave90 regression rerun passed Viewer downgrade and three-save stale geometry editor. Mixed conflict resolution is unit-tested; browser proof here exercises successful mixed replay, not mixed conflict review.

## #112 — two distinct parent-only moves
[Issue #112](https://github.com/drunkod/dim0/issues/112); [Wave 91 evidence](../wave91/).
Reuse the shared protected adoption validator and existing Jazz transaction. Permit one or two initially authorized existing child parent changes together across existing root folders; preserve all IDs and unrelated payloads. Reject a third move, unknown destination, added/deleted records, other payload changes, or a new participant after a previous single-child move. Server compares all canonical rows before any writes. Focused server suite 9/9 passed; two-child exact replay and stale second child with zero partial writes and zero success receipts. Focused client validator regression passes. No separate two-move browser journey claimed.

## #81 — assistant full-chat comparison
[Source comparison](81-full-chat-review.md). Original full-page action is not provided to the Jazz shared drawer. Original signed-in runtime was not established; no matched original runtime or production route fix claimed. A board-scoped conversation must not be sent blindly to the global-chat route.

## #110 — document authority reload
[Issue #110](https://github.com/drunkod/dim0/issues/110). Extended the existing assistant fixture to reload owner and independent Viewer after actual v1→v2 replacement. First run stopped at the disabled composer because provider credentials intentionally do not persist across reloads. Correction 02 restores the existing synthetic provider fixture setup after reload, explicitly verifies the blank key and retains all citation assertions. The corrected installed-Helium journey emitted WAVE92_DOCUMENT_RELOAD_PASS: both actual page reloads, same document ID, version 2, exact native/MCP citations, and obsolete native/MCP term absent. The broader assistant run exit is 0. Provider responses are scripted, not real live inference. No provider credential stores or real keys used.

## Integration and publication
PR #218 exact previously qualified af9c72837fc18abc67b3f75dc663c66aa23f55e3 was published via a normal fast-forward to feat/wave69-checkout-drain. All 71 hosted checks succeeded, clean draft status. No force-push, merge or issue closure. Wave92 focused work remains on its local continuation branch.

Final frontend and server TypeScript checks and targeted frontend ESLint passed. See [qualification record](evidence/qualification.json), including original failure summaries, final exit codes and log hashes. Browser evidence files remain in the local disposable Wave92 evidence directory, with hashes in the record. The full current integration suite was not rerun; Wave91's 293/293 refers only to the independently qualified PR #218 correction.
