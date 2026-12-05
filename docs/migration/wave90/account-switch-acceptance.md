# Wave 90 — account switch (#113)

Pinned parent: 64519875daf8c6e81559c62f651a464581010ec8. [Issue #113](https://github.com/drunkod/dim0/issues/113); previous [Wave 89 acceptance](../wave89/acceptance.md).

CodeGraph traced readOfflineIdentity -> useOfflineMarkdown -> replayOfflineMarkdown -> submitJazzNoteOutboxEntry. No production changes were required for this bounded browser proof. The two architect-authored final test files were mechanically reproduced by two isolated gpt-6-luna low workspace-write executors. Both exited 0; independent inventory, hash and byte checks passed.

Installed Helium on fresh disposable storage: three title-bearing saves, cold offline restart, leave the offline route before reconnecting, sign out, create a distinct passkey account in the same profile, prove absence of Owner board/draft UI and zero canvas mutations online/offline/reconnected. Original outbox rows remain exact; replacement outbox is empty. Sign out replacement; cold restart with the original synthetic passkey retained only in process memory; sign in as original subject/account. Canonical row still version 1. Offline UI shows original three drafts; reconnect sends exactly the three original request IDs in order, distinct receipts/events, canonical version 4, empty journal, zero unexpected/offline writes. Exit 0.

Evidence JSON and hashes are in evidence/. Source and packet hashes are pinned in handoffs/. Original logs and screenshots: /Users/test/work/wave90-switch-svtpd54f.

This is not a same-tab identity change during an in-flight request, a Viewer downgrade proof, an independent MCP proof, or a full integration-suite rerun. No production credentials, public hosting, real accounts or billing were used. PR #218 failure is three stale expected board defaults; the local correction b591069652bea300be3241ed78fadba0a2c1c583 is already available separately and included in the later Wave 90 baseline. Hosted CI has not rerun.
