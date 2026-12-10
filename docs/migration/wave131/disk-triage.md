# Wave131 MacBook disk triage

Read-only inventory at the Wave131 pinned base, with main 4331c9e93ddad89e992deef86b1de26ae8578896. During the qualification run free disk measured 4.98 GiB; the initial pre-build df reading was 6.0 GiB. Free space fluctuates with temporary test stores. 24 registered worktrees; 13 are clean, reachable from current main, unlocked and inactive, qualifying for **manual review**, not unconditional removal.

Active checkout dim0-wave93-recovery: webui/node_modules 1.10 GiB. Preserve this dependency installation and shared build. The candidate worktrees contain about 14.04 GiB of reported generated directory usage in aggregate, not a promise of physical reclaimable bytes (APFS clones, pnpm links, shared caches and hard links may reduce actual savings).

| Worktree | Head | Clean | In main | Generated GiB | Disposition |
|---|---|---|---|---:|---|
| dim0-wave48-parity | ec7cb874 | yes | yes | 2.86 | Review only |
| dim0-fix-canvas-48-49 | d8bb0b21 | yes | yes | 2.78 | Review only |
| dim0-wave10-107 | 8e422024 | yes | yes | 2.37 | Review only |
| dim0-jazz-port | ccd56cd8 | no | no | 2.02 | Preserve (not yet qualified for cleanup) |
| dim0-113-jazz-offline-edits | e84c0c0d | no | yes | 1.86 | Preserve (not yet qualified for cleanup) |
| dim0-105-106-jazz-local-workspace | c2631362 | yes | yes | 1.86 | Review only |
| dim0-assistant-note-body | 8db7dc05 | yes | yes | 1.72 | Review only |
| dim0-wave93-recovery | adfbe918 | no | no | 1.10 | Preserve active |
| dim0-wave49-parity | 4a0d4a09 | yes | no | 0.65 | Preserve (not yet qualified for cleanup) |
| integration | af9c7283 | yes | yes | 0.65 | Review only |
| dim0-wave47-203 | 8bf0e080 | yes | no | 0.65 | Preserve (not yet qualified for cleanup) |
| dim0-wave45-120 | 4d03ab4f | yes | no | 0.63 | Preserve (not yet qualified for cleanup) |
| dim0-ui-regression-sprint-83-92 | 60664f3b | yes | yes | 0.63 | Review only |
| dim0-117-jazz-private-threads | e9e24631 | yes | yes | 0.60 | Review only |
| dim0-wave33-central | f5930479 | yes | no | 0.58 | Preserve (not yet qualified for cleanup) |
| dim0-wave46-acceptance | 89f67a57 | yes | no | 0.58 | Preserve (not yet qualified for cleanup) |
| dim0-wave30-size-print | 791ad93f | no | yes | 0.58 | Preserve (not yet qualified for cleanup) |
| dim0-wave50-global | e40f6f1c | yes | yes | 0.58 | Review only |
| dim0-wave47-overview | 6f09b535 | yes | no | 0.58 | Preserve (not yet qualified for cleanup) |
| dim0-mocklab-60664f3b | 60664f3b | no | yes | 0.03 | Preserve (not yet qualified for cleanup) |
| dim0-chat-mcp-parity-roadmap-20261201 | dcd01b26 | yes | yes | 0.00 | Review only |
| dim0-wave103-roadmap | 635b6f7c | yes | yes | 0.00 | Review only |
| dim0-wave49-original | 1bf00bae | yes | yes | 0.00 | Review only |
| dim0-wave93-delivery | 58c08f47 | yes | yes | 0.00 | Review only |

[Machine-readable inventory](disk-inventory.json). Measurements use du -sk for known generated directories; absence means not observed, not proof of zero unique data. Clean means git status --porcelain --untracked-files=normal returned empty; ignored files can still contain unique evidence, caches, data or credentials. Reachability uses Git merge-base --is-ancestor HEAD origin/main; branch names and status are not a deletion authorization. No contents of user files or credentials were inspected. No files or worktrees were removed.

Before future cleanup: independently check each candidate's current status, locks and branch reachability, active processes, ignored/untracked evidence and unique data, preserve required files and verify a recovery copy; then remove only explicitly approved generated artifacts or obsolete worktrees without force. Do not remove active dependencies, dirty or nonmerged worktrees, shared original reference worktree, research artifacts or in-flight test stores. Prefer reviewing the largest generated-only directories first.
