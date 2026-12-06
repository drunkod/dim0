<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 6b15ae98822937267b965f7534cf8a5190fbb425dcbfb6a35ccc468f49b0151e. -->
# Wave 134 exact implementation packet 10
Pinned base: 322978db76447c3251366a1ec15d3dae9da49c5a. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Reproduce exact centrally observed cleanup verification metadata, four exact archived HEAD offline installs with scripts disabled, original dirs untouched, before/after lsof and lock hash, three PNPM materializations pass, one npm cache failure. No worker installs, deletions or process changes.
Source documentation/examples: https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave133/cleanup-review.md; live Git, lsof, archived HEAD, npm ci and pnpm frozen offline installs
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "docs/migration/wave134/cleanup-verification.json", "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "mode": "0644", "origin": "empty placeholder"}, {"path": "docs/migration/wave134/cleanup-verification.md", "sha256": "d0b7a12dfc8b96e50585ca6507a92c4f23cc09c05d8251602bdb94293c75a4e6", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:docs/migration/wave133/cleanup-review.md"}]
Expected hashes: [{"path": "docs/migration/wave134/cleanup-verification.json", "operation": "create", "baseline_sha256": null, "expected_sha256": "1909bd7513374d25962766f9ed4ad7667ab9bf2d073f76c98633f111d016b89c", "mode": "0644"}, {"path": "docs/migration/wave134/cleanup-verification.md", "operation": "create", "baseline_sha256": null, "expected_sha256": "94f8739acbdc0e45eca6eefc2229abfda2a66c5f0b9b065aad65882b0d078687", "mode": "0644"}]

*** Begin Patch
*** Update File: docs/migration/wave134/cleanup-verification.json
@@
+{
+  "main": "4331c9e93ddad89e992deef86b1de26ae8578896",
+  "active_checkout": "dim0-wave93-recovery",
+  "candidates": [
+    {
+      "worktree": "dim0-105-106-jazz-local-workspace",
+      "head": "c263136283643d7b6a2a4afa1362a22d58ef2a2f",
+      "directory": "webui/node_modules",
+      "prior_reported_kib": 1334436,
+      "before": {
+        "head_matches": true,
+        "clean": true,
+        "main_reachable": true,
+        "lsof_exit": 0,
+        "observed_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "lock_sha256": "396a1861e8c87a55ed7c0d206619e3d1c7d37238fa07d07e71d7f05957824076"
+      },
+      "install_attempted": true,
+      "offline": true,
+      "scripts_disabled": true,
+      "reinstall_verified": false,
+      "manager": "npm",
+      "manager_version": "11.20.0",
+      "command": "npm ci --offline --ignore-scripts --no-audit --no-fund --no-progress",
+      "elapsed_seconds": 34.1,
+      "exit": 1,
+      "installed_directory_present": false,
+      "lock_unchanged": true,
+      "outcome": "offline cache incomplete or package unavailable",
+      "disposable_removed": true,
+      "after": {
+        "head_matches": true,
+        "clean": true,
+        "main_reachable": true,
+        "lsof_exit": 0,
+        "observed_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "lock_sha256": "396a1861e8c87a55ed7c0d206619e3d1c7d37238fa07d07e71d7f05957824076"
+      },
+      "inactivity_rechecked": true
+    },
+    {
+      "worktree": "dim0-105-106-jazz-local-workspace",
+      "head": "c263136283643d7b6a2a4afa1362a22d58ef2a2f",
+      "directory": "integrations/patchboard/node_modules",
+      "prior_reported_kib": 612212,
+      "before": {
+        "head_matches": true,
+        "clean": true,
+        "main_reachable": true,
+        "lsof_exit": 0,
+        "observed_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "lock_sha256": "4a5422280adc43bccc74f6477aa72c3fed1638499bb53af848ecc8798fe8b670"
+      },
+      "install_attempted": true,
+      "offline": true,
+      "scripts_disabled": true,
+      "reinstall_verified": true,
+      "manager": "pnpm",
+      "manager_version": "12.11.2",
+      "command": "pnpm install --offline --frozen-lockfile --ignore-scripts --reporter=append-only",
+      "elapsed_seconds": 3.0,
+      "exit": 0,
+      "installed_directory_present": true,
+      "lock_unchanged": true,
+      "outcome": "offline dependency materialization passed (lifecycle scripts disabled)",
+      "disposable_removed": true,
+      "after": {
+        "head_matches": true,
+        "clean": true,
+        "main_reachable": true,
+        "lsof_exit": 0,
+        "observed_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "lock_sha256": "4a5422280adc43bccc74f6477aa72c3fed1638499bb53af848ecc8798fe8b670"
+      },
+      "inactivity_rechecked": true
+    },
+    {
+      "worktree": "dim0-wave50-global",
+      "head": "e40f6f1c71776654aa847c514f3e3a3d82390e5e",
+      "directory": "integrations/patchboard/node_modules",
+      "prior_reported_kib": 612212,
+      "before": {
+        "head_matches": true,
+        "clean": true,
+        "main_reachable": true,
+        "lsof_exit": 0,
+        "observed_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "lock_sha256": "c3388f8964eddbb91a113b40948fadef98b0aa7d0ccffe55dae94bad4349c2e5"
+      },
+      "install_attempted": true,
+      "offline": true,
+      "scripts_disabled": true,
+      "reinstall_verified": true,
+      "manager": "pnpm",
+      "manager_version": "12.11.2",
+      "command": "pnpm install --offline --frozen-lockfile --ignore-scripts --reporter=append-only",
+      "elapsed_seconds": 2.0,
+      "exit": 0,
+      "installed_directory_present": true,
+      "lock_unchanged": true,
+      "outcome": "offline dependency materialization passed (lifecycle scripts disabled)",
+      "disposable_removed": true,
+      "after": {
+        "head_matches": true,
+        "clean": true,
+        "main_reachable": true,
+        "lsof_exit": 0,
+        "observed_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "lock_sha256": "c3388f8964eddbb91a113b40948fadef98b0aa7d0ccffe55dae94bad4349c2e5"
+      },
+      "inactivity_rechecked": true
+    },
+    {
+      "worktree": "integration",
+      "head": "af9c72837fc18abc67b3f75dc663c66aa23f55e3",
+      "directory": "integrations/patchboard/node_modules",
+      "prior_reported_kib": 681032,
+      "before": {
+        "head_matches": true,
+        "clean": true,
+        "main_reachable": true,
+        "lsof_exit": 0,
+        "observed_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "lock_sha256": "c3388f8964eddbb91a113b40948fadef98b0aa7d0ccffe55dae94bad4349c2e5"
+      },
+      "install_attempted": true,
+      "offline": true,
+      "scripts_disabled": true,
+      "reinstall_verified": true,
+      "manager": "pnpm",
+      "manager_version": "12.11.2",
+      "command": "pnpm install --offline --frozen-lockfile --ignore-scripts --reporter=append-only",
+      "elapsed_seconds": 2.0,
+      "exit": 0,
+      "installed_directory_present": true,
+      "lock_unchanged": true,
+      "outcome": "offline dependency materialization passed (lifecycle scripts disabled)",
+      "disposable_removed": true,
+      "after": {
+        "head_matches": true,
+        "clean": true,
+        "main_reachable": true,
+        "lsof_exit": 0,
+        "observed_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "lock_sha256": "c3388f8964eddbb91a113b40948fadef98b0aa7d0ccffe55dae94bad4349c2e5"
+      },
+      "inactivity_rechecked": true
+    }
+  ],
+  "removed_original_directories": [],
+  "free_bytes": 5479235584
+}
*** End Patch

*** Begin Patch
*** Update File: docs/migration/wave134/cleanup-verification.md
@@
-# Wave133 dependency cleanup review
+# Wave134 cleanup verification
[SINGLE SPACE PATCH CONTEXT LINE]
-Reviewed 23 of 24 worktrees (active dim0-wave93-recovery excluded) and 24 generated dependency directories at main 4331c9e93ddad89e992deef86b1de26ae8578896. Read-only lsof -nP -Fn, Git status/reachability, tracked lockfile equality and ignored-directory metadata, no process command lines or file contents. lsof reports visible handles at one instant and cannot prove future inactivity.
+Rechecked all four [Wave133 dependency candidates](../wave133/cleanup-review.md) at their exact Git heads. Each was clean, main-reachable, ignored, untracked, had matching tracked lockfile bytes and zero observed open paths before and after the test. Archived only the pinned Git tree into a fresh disposable directory; no original directory was edited or removed. Ran actual offline dependency installs with lifecycle scripts disabled and exact lockfile unchanged, with 120-second and free-space bounds. Original package-manager versions observed. The test's temporary directories were removed; no raw private package logs published. This verifies materialization, not lifecycle/native builds or future process inactivity.
[SINGLE SPACE PATCH CONTEXT LINE]
-## Candidate dependency directories
+| Worktree | Dependency directory | Prior GiB | Manager | Observed outcome | Exit |
+|---|---|---:|---|---|---:|
+| dim0-105-106-jazz-local-workspace | webui/node_modules | 1.27 | npm 11.20.0 | offline cache incomplete or package unavailable | 1 |
+| dim0-105-106-jazz-local-workspace | integrations/patchboard/node_modules | 0.58 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |
+| dim0-wave50-global | integrations/patchboard/node_modules | 0.58 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |
+| integration | integrations/patchboard/node_modules | 0.65 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |
[SINGLE SPACE PATCH CONTEXT LINE]
-| Worktree | Directory | Reported GiB | Tracked lockfile |
-|---|---|---:|---|
-| dim0-105-106-jazz-local-workspace | webui/node_modules | 1.27 | webui/package-lock.json |
-| dim0-105-106-jazz-local-workspace | integrations/patchboard/node_modules | 0.58 | integrations/patchboard/pnpm-lock.yaml |
-| dim0-wave50-global | integrations/patchboard/node_modules | 0.58 | integrations/patchboard/pnpm-lock.yaml |
-| integration | integrations/patchboard/node_modules | 0.65 | integrations/patchboard/pnpm-lock.yaml |
-
-4 directories, 3.09 GiB estimated sum of du sizes; APFS sharing/hard links may reduce actual recovery. Each is ignored with zero tracked files; worktree clean and main-reachable; checked-in lockfile unchanged; zero open paths observed in worktree and directory. This is a conservative reinstall candidate list, not verified offline reinstall or authorization to remove. Inspect local patches, linked packages and unique ignored data before removal; preserve/verify recovery copy if needed, recheck processes and obtain explicit cleanup decision. The three largest earlier candidates still have open paths: dim0-fix-canvas-48-49 (15), dim0-wave10-107 (12), dim0-wave48-parity (13). Do not remove them. No removal or actual reclaimed space. Observed free space 5.08 GiB. See [inventory](cleanup-review.json).
+Three candidates (estimated 1.82 GiB) passed offline script-disabled reinstall and the current inactivity recheck. The remaining frontend npm dependency directory was not reproducible from the available offline cache. Preserve it until missing packages can be recovered and verified. Do not equate reported directory sizes with actual APFS space reclaimed; no original directories removed, no actual reclaimed bytes measured. Before any approved removal recheck visible handles, unique local changes/patches, full runtime/lifecycle reinstall requirements and recovery copy. Active checkout dim0-wave93-recovery preserved. Free space after disposable tests 5.10 GiB. See [exact metadata](cleanup-verification.json).
*** End Patch
