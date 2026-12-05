# Issue #60 — original M0 / two-tool M1 closeout review

Pinned pre-wave source: ee56d8646935d53285adbf5ca19a7c993bcd71db. Scope is the explicit per-board/per-tab observation experiment, single-process local web, only create_canvas_entity and update_canvas_entity. This does not claim general external-agent run tracking or authorize rollout.

| Original checklist | Existing evidence at recorded revisions | Remaining check |
| --- | --- | --- |
| Flag off/default embedded; explicit mode; draft/history; blocked compact/drawer/hotkey; busy/unready | [Wave80 EN actual UI](../wave80/acceptance.md), candidate 1b2624728f8ae1f8c6efa51b956fadcbc8f9e83c; [Wave81 EN](../wave81/acceptance.md), source 1084f6c21eaa59255472e22606d07d3efb396221; [Wave93 restored RU labels](../wave93/acceptance.md) | Reuse recorded acceptance and verify current hosted regressions, do not claim initial RU failure passed. |
| Real external SDK create/update with deterministic active/recent and canonical readback | [Wave94 independent OAuth Editor / Russian desktop/mobile](../wave94/acceptance.md), qualified head 147784ed94a4f3375900e173bfe4d2bc8dd9f8a7 (merged PR #220). | Same tools overlap in one actual browser journey. |
| Idle grant/list/manual/denied/foreign; unauthorized status read; stale/out-of-order and restart | [Wave81 negative actual callback](../wave81/evidence/mcp-activity-negative.json), [authorized route](../wave81/evidence/authorized-activity-route.json), [Wave82 restart](../wave82/acceptance.md) source 6a426f2be0de67b4d61682127ab97b0a4af5773f. Existing private-mcp-reconnect-grant tests cover revoked grant reuse denial. | Revocation + visible activity drain in a single installed external-OAuth journey not yet established; do not infer it from independent unit tests. |
| Overlap, independent completion, honest result, manual edit while observing | [Wave81 actual registered in-process SDK callbacks](../wave81/evidence/mcp-callback-overlap.json); [Wave94 external client](../wave94/acceptance.md). | Wave99 real independent OAuth SDK overlap, count 1/2/1/0, manual edit while two active, control quiet, stop polling. Consult actual Wave99 acceptance result rather than this planned gate. |
| EN/RU 430px and desktop; keyboard/focus; bounds; safe status; no exit polls | [Wave81 EN](../wave81/acceptance.md), [Wave94 RU](../wave94/acceptance.md), [Wave82 continuous status](../wave82/acceptance.md). | Reuse exact earlier viewport evidence; Wave99 overlap deliberately desktop EN only. |
| M0/M1 separately reviewable, deployment limitation explicit | [Wave80 M0](../wave80/contract.md); [Wave81 M1](../wave81/contract.md). | No M2 expansion or multi-worker claims. |

## Closure decision

If the Wave99 overlap proof passes, the original successful two-tool overlap and concurrent manual-edit experiment is qualified locally, but do not close #60 until the exact candidate has merged after hosted checks and the remaining revoked-grant visible drain/reconnect condition is verified or explicitly scoped out by the maintainer. Keep separate #57/#59 open. M2 is follow-on exploration, not a basis for silently claiming new coverage. Uninstrumented tools include patch, delete, formatting, applets, catalog and typed records. No remote Stop action, grant revocation on local mode switch, or global lock should be added.

Wave99 result and exact revision: see acceptance.md and acceptance-results.json when qualified. This record itself is a source/checklist assessment, not a test result.
