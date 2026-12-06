# Wave134 cleanup verification

Rechecked all four [Wave133 dependency candidates](../wave133/cleanup-review.md) at their exact Git heads. Each was clean, main-reachable, ignored, untracked, had matching tracked lockfile bytes and zero observed open paths before and after the test. Archived only the pinned Git tree into a fresh disposable directory; no original directory was edited or removed. Ran actual offline dependency installs with lifecycle scripts disabled and exact lockfile unchanged, with 120-second and free-space bounds. Original package-manager versions observed. The test's temporary directories were removed; no raw private package logs published. This verifies materialization, not lifecycle/native builds or future process inactivity.

| Worktree | Dependency directory | Prior GiB | Manager | Observed outcome | Exit |
|---|---|---:|---|---|---:|
| dim0-105-106-jazz-local-workspace | webui/node_modules | 1.27 | npm 11.20.0 | offline cache incomplete or package unavailable | 1 |
| dim0-105-106-jazz-local-workspace | integrations/patchboard/node_modules | 0.58 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |
| dim0-wave50-global | integrations/patchboard/node_modules | 0.58 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |
| integration | integrations/patchboard/node_modules | 0.65 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |

Three candidates (estimated 1.82 GiB) passed offline script-disabled reinstall and the current inactivity recheck. The remaining frontend npm dependency directory was not reproducible from the available offline cache. Preserve it until missing packages can be recovered and verified. Do not equate reported directory sizes with actual APFS space reclaimed; no original directories removed, no actual reclaimed bytes measured. Before any approved removal recheck visible handles, unique local changes/patches, full runtime/lifecycle reinstall requirements and recovery copy. Active checkout dim0-wave93-recovery preserved. Free space after disposable tests 5.10 GiB. See [exact metadata](cleanup-verification.json).
