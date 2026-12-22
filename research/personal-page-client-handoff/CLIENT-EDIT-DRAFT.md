# Hold the Personal Page edit-start revision

This follow-up is still an isolated fixture. It changes no production code, runtime routes, permissions or native interfaces.

The negative control against the previous bridge reproduced a long-lived edit that started on version 4 but sent version 5 after a subscription refresh. The explicit draft API now holds the original version, membership and complete supported rules. A stale draft already observed locally sends no write. If the newer revision is not yet visible to the client, the server-shaped command still sends the original expected version and the published pure reducer rejects the stale write. Reviewing the new snapshot requires a new explicit draft and ID. Ordinary instant Save is unchanged; an unknown outcome is still retried only by explicitly repeating the exact held command within the same active context.

The separate fence layer ensures a callback during client normalization cannot replace an in-progress attempt or dispatch an old draft. The local fixture treats a valid ID submitted against a known-stale draft as spent; it does not send it to the server.

- Base: `8105f4fe0f640b93dfc1215a1a386b18d133e877`; predecessor client fixture tree `9c8e6bcbba9fdb8cf0aa06bb6f49b63cbb38faec`; final source-only fixture tree `1dc41bbe6f56ed3bddbcf8d50fec5238b4ace83c`.
- Independent published-reducer fixture: negative baseline 0/1 (expected), final 6/6. Standalone bridge fixture on the final tree: 15/15.
- Native Jazz, OAuth, actual transport, browser and CI are not part of this verification.

With the same local DIM0 base and pinned published Jazz v2 patch described in [README.md](README.md), run the current positive check from this directory (expected 6/6, exit 0):

```sh
bash CLIENT-DRAFT-QA.sh "$LOCAL_DIM0_REPO" "$EXACT_JAZZ_V2_PATCH" \
  5ba078d842b6d382532e455d7029f4c0487bac8507c53df0c1875da98ce8639d \
  fae75f358b7eac861dbcd8af7df22c37b007ebf9 \
  48eca2a8d73094c82b54f529843cdf6b66bc4a0fa4f24950e10e265d7765aa8e \
  1dc41bbe6f56ed3bddbcf8d50fec5238b4ace83c
```

To reproduce the old bug against the predecessor, run this negative control separately. It deliberately exits 1 with the single edit-start assertion failing; do not put it before the positive command in a fail-fast shell script.

```sh
bash CLIENT-DRAFT-QA.sh "$LOCAL_DIM0_REPO" "$EXACT_JAZZ_V2_PATCH"
```
