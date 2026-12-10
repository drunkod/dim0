# Wave135 cleanup recheck

Rechecked all four [Wave134 candidates](../wave134/cleanup-verification.md) at their recorded exact heads; observed Git clean/reachability, ignored dependency paths, zero tracked dependency files, exact verified lockfile SHA256 and visible lsof handles. Active checkout excluded. No original directories or processes modified. No package install repeated.

| Worktree | Directory | Open path observations | Prior offline materialization | Current identity/inactivity |
|---|---|---:|---|---|
| dim0-105-106-jazz-local-workspace | webui/node_modules | 0 | failed: incomplete cache | pass |
| dim0-105-106-jazz-local-workspace | integrations/patchboard/node_modules | 0 | passed | pass |
| dim0-wave50-global | integrations/patchboard/node_modules | 0 | passed | pass |
| integration | integrations/patchboard/node_modules | 0 | passed | pass |

3 candidates retain prior offline script-disabled install evidence plus current metadata checks, estimated 1.82 GiB. Runtime rebuilds and actual reclaimed space remain unverified. Frontend cache failure remains excluded. Current lsof observations do not prove future inactivity. No approved removal in this wave; repeat these checks immediately before any authorized removal, inspect unique local modifications and linked packages, and preserve a verified recovery copy where required. Free space 6.08 GiB. [Exact metadata](cleanup-recheck.json).
