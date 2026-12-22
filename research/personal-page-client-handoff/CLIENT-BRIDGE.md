# DIM0 private Page: isolated Jazz v2 client bridge

This research module is **not mounted to the existing fixture Page UI or
production**. It is not a reconstruction of the lost `085dcb19` candidate.
It adds an injected synthetic client boundary, an in-memory example adapter,
and tests. The DIM0 base is `8105f4fe0f640b93dfc1215a1a386b18d133e877`,
base tree `9fa3b057e9859aadd01583130a1044841ebcf76a`. Apply above the exact
five-patch prior fixture tree `ae2e619dc4433c4055b82b284b7da85ee60bc4ea`:

    git apply --index --check CLIENT-BRIDGE.patch
    git apply --index CLIENT-BRIDGE.patch
    git apply --index --check CLIENT-BRIDGE-LIFETIME.patch
    git apply --index CLIENT-BRIDGE-LIFETIME.patch
    git write-tree
    node --test research/personal-page-sprint/page-jazz-v2-client.test.mjs

Intermediate tree `c8c7a6ccc4f6f9a37a83fe575633df3d1c63d346`;
final tree `9c8e6bcbba9fdb8cf0aa06bb6f49b63cbb38faec`. No dependencies were installed.

## Source and fixture port

Exact source: [published Jazz v2 archive commit](https://github.com/drunkod/dim0/commit/da8d6ae3a1735c2614fe4c15a2a4666a37c4e827),
[archived v2 patch](https://github.com/drunkod/dim0/blob/da8d6ae3a1735c2614fe4c15a2a4666a37c4e827/docs/research/community-views/jazz-page-v2-20261222/dim0-page-jazz-source-v2.patch)
(digest `78778c73a97680b4b8a04423dcfa7a0f826f03f432d33baefb2d9ac5084ec524`).
The exact symbols inspected are `Rules`, `Snapshot`, `Receipt`, `parseRules`,
`parseCommand`, `decide`, `readOwnPage`, `saveOwnPage`, and `watchOwnPage`
in the archive's `page-private-contract.ts` and `page-private-jazz.ts`.

Import `createPageJazzClient({openPort,onState})` from
`research/personal-page-sprint/page-jazz-v2-client.mjs`. Its methods are
`bind(scope|null)`, `reconnect()`, `refresh()`, `save(partialRules,requestId)`,
`retry()`, and `state()`. A synthetic `scope` contains
`{accountId,boardId,pageId}`. The trusted injected `openPort(scope)`
returns a scoped local adapter:

- `readOwnPage(emit, expectedEpoch?)` and `saveOwnPage(command, ack)`
  complete their Promise after emitting exactly one result, or reject.
- `watchOwnPage(signal,wake,end)` returns a disposer after subscription.
  Normal `wake()` has no payload and only asks for a fresh read.
- `canPersonalize()` is a synchronous, local UI admission check; the
  actual operation remains the scoped host's responsibility.

These are dependency-free wrappers shaped by the published callbacks, not
real connector calls. The example uses explicit synthetic scopes and an
in-memory store; it implements no real route, member, or OAuth admission.

## Behavior and limits

The archive rules strictly permit two keys: `hideOptionalDescription`
(boolean) and `meetingPlace` (`normal` or `first`). The full replacement
preserves the other supported value on an edit. Unknown keys fail closed;
there is no permissive extension to preserve and no queue/reverse mapping.
A fresh explicit Save captures the current confirmed snapshot and a new ID.
An unknown result holds the exact original ID, full rules and original
expected version. A fresh own read can update the view only; it is not an
ACK, even if equal or newer. Only an explicit retry can reuse that ID.
An exact receipt has epoch, ID, version and changed; a no-op may keep the
same version and a replay may confirm an older version without restoring it.

The object context/transport/read leases fence delayed reads, old watchers
and Save callbacks through A→B→A, logout, reconnect and membership rollover.
Admission can end after commit. If a sent Save is retired on a terminal
error, the public result exposes only detached status/error and an unknown
outcome; no old snapshot, command, receipt, retry, or rollback claim.
To reuse this in a long-lived editor, pin its edit-start lease, rules and
version or refuse stale submit. This unmounted bridge's save method assumes
an immediate explicit action from the currently displayed snapshot.
No native Jazz execution, real authorization/OAuth closure, actual delivery,
real data, Mac, CI, or integration into a production Page was tested.
