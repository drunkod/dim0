# Wave133 dependency cleanup review

Reviewed 23 of 24 worktrees (active dim0-wave93-recovery excluded) and 24 generated dependency directories at main 4331c9e93ddad89e992deef86b1de26ae8578896. Read-only lsof -nP -Fn, Git status/reachability, tracked lockfile equality and ignored-directory metadata, no process command lines or file contents. lsof reports visible handles at one instant and cannot prove future inactivity.

## Candidate dependency directories

| Worktree | Directory | Reported GiB | Tracked lockfile |
|---|---|---:|---|
| dim0-105-106-jazz-local-workspace | webui/node_modules | 1.27 | webui/package-lock.json |
| dim0-105-106-jazz-local-workspace | integrations/patchboard/node_modules | 0.58 | integrations/patchboard/pnpm-lock.yaml |
| dim0-wave50-global | integrations/patchboard/node_modules | 0.58 | integrations/patchboard/pnpm-lock.yaml |
| integration | integrations/patchboard/node_modules | 0.65 | integrations/patchboard/pnpm-lock.yaml |

4 directories, 3.09 GiB estimated sum of du sizes; APFS sharing/hard links may reduce actual recovery. Each is ignored with zero tracked files; worktree clean and main-reachable; checked-in lockfile unchanged; zero open paths observed in worktree and directory. This is a conservative reinstall candidate list, not verified offline reinstall or authorization to remove. Inspect local patches, linked packages and unique ignored data before removal; preserve/verify recovery copy if needed, recheck processes and obtain explicit cleanup decision. The three largest earlier candidates still have open paths: dim0-fix-canvas-48-49 (15), dim0-wave10-107 (12), dim0-wave48-parity (13). Do not remove them. No removal or actual reclaimed space. Observed free space 5.08 GiB. See [inventory](cleanup-review.json).
