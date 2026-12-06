# Wave132 cleanup review

All three candidates are clean and reachable from main 4331c9e93ddad89e992deef86b1de26ae8578896. Generated dependency directories are ignored, contain zero tracked files, and have checked-in lockfiles matching their exact heads. This supports a future reinstall plan, not proof of offline reproducibility; no reinstall performed. Read-only lsof -nP -Fn observed open paths under each worktree. No contents or command-line secrets inspected. Open path counts are observations (may repeat), not unique process counts; lsof is limited to visible handles. No cleanup is approved on these facts alone.

| Worktree | Generated directory | Reported GiB | Open path observations in directory | In worktree | Tracked lockfile |
|---|---|---:|---:|---:|---|
| dim0-fix-canvas-48-49 | webui/node_modules | 2.21 | 6 | 15 | webui/package-lock.json |
| dim0-fix-canvas-48-49 | integrations/patchboard/node_modules | 0.57 | 3 | 15 | integrations/patchboard/pnpm-lock.yaml |
| dim0-wave10-107 | webui/node_modules | 2.37 | 12 | 12 | webui/package-lock.json |
| dim0-wave48-parity | webui/node_modules | 2.21 | 0 | 21 | webui/package-lock.json |
| dim0-wave48-parity | integrations/patchboard/node_modules | 0.65 | 14 | 21 | integrations/patchboard/pnpm-lock.yaml |

Even the frontend installation in dim0-wave48-parity with zero directly observed handles is in a worktree with active handles elsewhere. Preserve all three pending process ownership/usage review, unique ignored artifact inventory, verified recovery copy and explicit cleanup decision. Preserve the active checkout dim0-wave93-recovery. No deletion; no post-removal savings to report. Observed free space 5.05 GiB during review. [Inventory](cleanup-review.json).
