# Personal Page — isolated Jazz v2 handoff

Base: [`8105f4fe0f640b93dfc1215a1a386b18d133e877`](https://github.com/drunkod/dim0/commit/8105f4fe0f640b93dfc1215a1a386b18d133e877). This is a source example and synthetic test package, not the missing `085dcb19` candidate or native acceptance. It is separate from the SQLite/client recovery prototype and the Page copy changes in #425. Nothing here mounts a production route or changes the application tree.

## Artifacts

- [Jazz v2 patch](dim0-page-jazz-source-v2.patch): typed server source, schema and raw permission inputs, pure contract tests and a pending native fixture. Apply directly to the base in a disposable checkout, **not** to v1.
- [Migration guard and OAuth fixture](dim0-jazz-v2-integration-fixture.mjs): Node-only migration-manifest checker and a synthetic scenario with explicit ports for a future real host. No product integration, credentials or user data. The version here omits only a private attachment reference from a header comment.
- [SHA256SUMS](SHA256SUMS): digests of these two published files.

## Contract

A verified server-side lease binds the account, board, canonical Page and membership. A member-row UUID identifies the lifetime of personal settings; a role version governs current admission and subscription validity. Same membership after a role change keeps settings and their version. Leave/rejoin rotates the UUID and starts with defaults. The Organizer's shared records and Applet are not written by this adapter.

A new command carries `membershipEpoch`, `expectedVersion`, `requestId` and `rules`. The prototype reads or writes under the verified account × board × Page and stores a separate receipt in the same Jazz transaction as a changed preference. An exact same-epoch replay returns its original receipt, even after a later update; unequal input under the same ID conflicts. A receipt is evidence of a write outcome, not of delivery. The watch emits only a wake with no payload, not a notification over the board-wide SSE stream; the client then reads under fresh authorization. Client recovery is a separate workstream.

## Run the available checks

```sh
git apply --check --whitespace=error /path/to/dim0-page-jazz-source-v2.patch
# In a disposable checkout of the exact base only:
git apply /path/to/dim0-page-jazz-source-v2.patch
cd integrations/patchboard/apps/server
node --test test/page-private-contract.test.mjs
# Companion checks can be run from anywhere:
node --check /path/to/dim0-jazz-v2-integration-fixture.mjs
node /path/to/dim0-jazz-v2-integration-fixture.mjs --self-test
```

Recorded on the exact base: patch application check exit 0; **8/8** pure contract checks; companion **4/4** self-tests and syntax check exit 0; one separate smoke used the v2 reducer and simulated transport. None ran Jazz, HTTP or OAuth. The native fixture and the baseline grant-drain integration test stopped before assertions on missing `jazz-tools`. The Connected Apps browser fixture stopped before assertions on missing MCP SDK; issuing and refreshing tokens also needs linked Better Auth/OAuth provider and Playwright.

Separate base-only observations: the real account reservation/drain primitives passed **2/2** on SQLite in memory with synthetic commit/rejection; the ordinary account-deletion stream registry closed idle A without changing B (**1/1**, unrelated quota module stubbed but not called); the actual post-token-verification grant-admission function passed **3/3** with synthetic grant rows. Those are not Page, live membership, OAuth token or Jazz acceptance. Existing membership checks on the shared stream run on an update or heartbeat, not an immediate close guarantee.

## Do not enable until these gates pass

1. An isolated runner needs already linked `jazz-tools@2.0.0-beta.5` and its matching Linux binding. Exact package files exist and their integrity was verified in cache; no ready linked runner was found. Do not equate cache availability with runtime. No installation or dependency changes were made.
2. Generate from the pinned schema package; require an add-only migration from `8a2d030366c3` for exactly `pagePersonalSettings` and `pagePersonalReceipts`; both direct-client policies deny CRUD. Use the companion to compare old/new manifests, then verify preservation by opening a populated synthetic old store twice with the new schema. Generated files have not been fabricated or accepted.
3. The host still needs a canonical Page resolver, a separate explicit `page:personalize` OAuth grant (no inherited or default permission and no expansion of `board:write`), a durable write admission/drain fence, and grant-addressed stream close. A commit before the fence may survive without an ACK; do not treat an interrupted response as absence of a write. Resolve the exact reserved operation before reporting the drain complete. Decide retention and cleanup before rollout.
4. Run actual Jazz and separate loopback OAuth/browser cases: already-open A and B; ordinary removal of A and separate Disconnect of A's grant; A closes without a Page update, B stays live. Re-check the Board and effective grants across normal refresh. Do not treat a denied new request as proof that an old stream closed.

The successor Disconnect example, if any, is separate from this baseline archive. No PR, main update, tag or workflow dispatch is part of this archive.
