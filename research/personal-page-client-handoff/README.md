# DIM0 Personal Page: isolated client fixture

This directory preserves the client slice only. The base is `8105f4fe0f640b93dfc1215a1a386b18d133e877`. The client-only fixture was tested at tree `9c8e6bcbba9fdb8cf0aa06bb6f49b63cbb38faec`, before adding this archival handoff. The reference contract is the [published Jazz v2 example](https://github.com/drunkod/dim0/commit/da8d6ae3a1735c2614fe4c15a2a4666a37c4e827); this work is not the unrecovered candidate or a native rollout.

The executable fixture lives in [personal-page-sprint](../personal-page-sprint/). This directory includes the seven authored client/fixture patches, independent replay, recovery, context and bridge checks, and notes for reproduction and acceptance.

## Verified locally on disposable fixtures

- Current edit-start fixture: 15/15 standalone bridge checks and 7/7 loopback server checks on the archived PR checkout. The separate [edit-start runner](CLIENT-EDIT-DRAFT.md) passed 6/6 against the published pure Jazz v2 reducer through a synthetic port.
- Earlier bridge baseline at `9c8e6bcb`: 10/10 independent reducer checks and 10/10 standalone bridge checks, with 6/6 synthetic client-context checks. Prior recovery set: 8/8 on the preceding context tree. These are not hosted CI or native Jazz execution.
- Stable request ID and held revision/rules on an explicit same-context retry; an empty signal only requests a fresh own read. No-op receipts preserve the version. Late results do not affect a new context. A fresh read does not stand in for a receipt.
- An already sent write can outlive a disconnected session. A terminal loss of context reports an unknown outcome without exposing the old snapshot, command or receipt; this client does not restore that attempt after a fresh bind.

## Reproduce the current snapshot-ordering fixes

See [CLIENT-SNAPSHOT-QA.md](CLIENT-SNAPSHOT-QA.md) for the current archived bridge and regression commands. The tests below reconstruct earlier layers and deliberately do not include the snapshot-ordering fix.

## Reproduce the predecessor bridge check

For the current draft fixture, run the positive command in [CLIENT-EDIT-DRAFT.md](CLIENT-EDIT-DRAFT.md). In a checkout of this PR, the standalone tests can also be run from the repository root with `node --test research/personal-page-sprint/page-jazz-v2-client.test.mjs research/personal-page-sprint/prototype.test.mjs`.

Use an existing Node 24, Git and shell environment. In addition to this directory, the runner takes a local repo containing the exact base and a read-only copy of `dim0-page-jazz-source-v2.patch` from the linked archive. Its SHA-256 is `78778c73a97680b4b8a04423dcfa7a0f826f03f432d33baefb2d9ac5084ec524`. The native patch is intentionally not duplicated here.

```sh
sha256sum -c SHA256SUMS.txt
bash CLIENT-BRIDGE-QA.sh "$LOCAL_DIM0_REPO" "$EXACT_JAZZ_V2_PATCH" \
  7665879cfcebee0433f9a35a2726f66bb90e5da29f46908993aa682afce85b07 \
  c8c7a6ccc4f6f9a37a83fe575633df3d1c63d346 \
  0ecf6646ef49e88fac16d4c81ad5b3847f0793e9225c856d63fbccd9c2936471 \
  9c8e6bcbba9fdb8cf0aa06bb6f49b63cbb38faec
```

## Out of scope

No production route or app entry point is changed. The bridge is not mounted in native DIM0. [Cloud Chrome smoke](browser-smoke/README.md) mounts only the synthetic browser fixture. Actual Jazz atomicity, verified grant/canonical Page binding, OAuth Disconnect, real recipient delivery and native browser acceptance remain separate gates. The fixture has synthetic identities and fixed backend routing; multi-context behavior is exercised by a test adapter, not by a new backend route.

The [edit-start revision follow-up](CLIENT-EDIT-DRAFT.md) adds explicit draft handling and its independent negative and positive checks.
