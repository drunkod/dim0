<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 83930ee0a1f1fc5a464b076d20c8e00cba115131b4c6b17bf9dcc4bacecd3d61. -->
# Wave 135 exact implementation packet 10
Pinned base: 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Reproduce read-only current candidate identity/inactivity evidence. No removal or install. Prior offline script-disabled verification is not a full runtime rebuild. Frontend cache incomplete remains excluded.
Source documentation/examples: https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/cleanup-verification.md; exact live Git and lsof metadata
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "docs/migration/wave135/cleanup-recheck.json", "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "mode": "0644", "origin": "empty placeholder"}, {"path": "docs/migration/wave135/cleanup-recheck.md", "sha256": "94f8739acbdc0e45eca6eefc2229abfda2a66c5f0b9b065aad65882b0d078687", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:docs/migration/wave134/cleanup-verification.md"}]
Expected hashes: [{"path": "docs/migration/wave135/cleanup-recheck.json", "operation": "create", "baseline_sha256": null, "expected_sha256": "ac383172ff4968bd25eb023298cfe1567c59a846abbe53e7d594c55ba54a7b5c", "mode": "0644"}, {"path": "docs/migration/wave135/cleanup-recheck.md", "operation": "create", "baseline_sha256": null, "expected_sha256": "720438a4132c34626792887620974f2272b374bea65b5b0aa9e33650328b6537", "mode": "0644"}]

*** Begin Patch
*** Update File: docs/migration/wave135/cleanup-recheck.json
@@
+{
+  "main": "4331c9e93ddad89e992deef86b1de26ae8578896",
+  "active_checkout": "dim0-wave93-recovery",
+  "lsof_exit": 0,
+  "candidates": [
+    {
+      "worktree": "dim0-105-106-jazz-local-workspace",
+      "head": "c263136283643d7b6a2a4afa1362a22d58ef2a2f",
+      "directory": "webui/node_modules",
+      "prior_reported_kib": 1334436,
+      "prior_offline_materialization_passed": false,
+      "current_inactivity_and_identity_checks_passed": true,
+      "checks": {
+        "exact_head": true,
+        "clean": true,
+        "main_reachable": true,
+        "visible_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "same_verified_lock_hash": true
+      },
+      "runtime_rebuild_verified": false,
+      "removed": false
+    },
+    {
+      "worktree": "dim0-105-106-jazz-local-workspace",
+      "head": "c263136283643d7b6a2a4afa1362a22d58ef2a2f",
+      "directory": "integrations/patchboard/node_modules",
+      "prior_reported_kib": 612212,
+      "prior_offline_materialization_passed": true,
+      "current_inactivity_and_identity_checks_passed": true,
+      "checks": {
+        "exact_head": true,
+        "clean": true,
+        "main_reachable": true,
+        "visible_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "same_verified_lock_hash": true
+      },
+      "runtime_rebuild_verified": false,
+      "removed": false
+    },
+    {
+      "worktree": "dim0-wave50-global",
+      "head": "e40f6f1c71776654aa847c514f3e3a3d82390e5e",
+      "directory": "integrations/patchboard/node_modules",
+      "prior_reported_kib": 612212,
+      "prior_offline_materialization_passed": true,
+      "current_inactivity_and_identity_checks_passed": true,
+      "checks": {
+        "exact_head": true,
+        "clean": true,
+        "main_reachable": true,
+        "visible_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "same_verified_lock_hash": true
+      },
+      "runtime_rebuild_verified": false,
+      "removed": false
+    },
+    {
+      "worktree": "integration",
+      "head": "af9c72837fc18abc67b3f75dc663c66aa23f55e3",
+      "directory": "integrations/patchboard/node_modules",
+      "prior_reported_kib": 681032,
+      "prior_offline_materialization_passed": true,
+      "current_inactivity_and_identity_checks_passed": true,
+      "checks": {
+        "exact_head": true,
+        "clean": true,
+        "main_reachable": true,
+        "visible_open_paths": 0,
+        "ignored": true,
+        "tracked_dependency_files": 0,
+        "directory_exists": true,
+        "lock_matches_head": true,
+        "same_verified_lock_hash": true
+      },
+      "runtime_rebuild_verified": false,
+      "removed": false
+    }
+  ],
+  "removed_original_directories": [],
+  "free_bytes": 6530842624
+}
*** End Patch

*** Begin Patch
*** Update File: docs/migration/wave135/cleanup-recheck.md
@@
-# Wave134 cleanup verification
+# Wave135 cleanup recheck
[SINGLE SPACE PATCH CONTEXT LINE]
-Rechecked all four [Wave133 dependency candidates](../wave133/cleanup-review.md) at their exact Git heads. Each was clean, main-reachable, ignored, untracked, had matching tracked lockfile bytes and zero observed open paths before and after the test. Archived only the pinned Git tree into a fresh disposable directory; no original directory was edited or removed. Ran actual offline dependency installs with lifecycle scripts disabled and exact lockfile unchanged, with 120-second and free-space bounds. Original package-manager versions observed. The test's temporary directories were removed; no raw private package logs published. This verifies materialization, not lifecycle/native builds or future process inactivity.
+Rechecked all four [Wave134 candidates](../wave134/cleanup-verification.md) at their recorded exact heads; observed Git clean/reachability, ignored dependency paths, zero tracked dependency files, exact verified lockfile SHA256 and visible lsof handles. Active checkout excluded. No original directories or processes modified. No package install repeated.
[SINGLE SPACE PATCH CONTEXT LINE]
-| Worktree | Dependency directory | Prior GiB | Manager | Observed outcome | Exit |
-|---|---|---:|---|---|---:|
-| dim0-105-106-jazz-local-workspace | webui/node_modules | 1.27 | npm 11.20.0 | offline cache incomplete or package unavailable | 1 |
-| dim0-105-106-jazz-local-workspace | integrations/patchboard/node_modules | 0.58 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |
-| dim0-wave50-global | integrations/patchboard/node_modules | 0.58 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |
-| integration | integrations/patchboard/node_modules | 0.65 | pnpm 12.11.2 | offline dependency materialization passed (lifecycle scripts disabled) | 0 |
+| Worktree | Directory | Open path observations | Prior offline materialization | Current identity/inactivity |
+|---|---|---:|---|---|
+| dim0-105-106-jazz-local-workspace | webui/node_modules | 0 | failed: incomplete cache | pass |
+| dim0-105-106-jazz-local-workspace | integrations/patchboard/node_modules | 0 | passed | pass |
+| dim0-wave50-global | integrations/patchboard/node_modules | 0 | passed | pass |
+| integration | integrations/patchboard/node_modules | 0 | passed | pass |
[SINGLE SPACE PATCH CONTEXT LINE]
-Three candidates (estimated 1.82 GiB) passed offline script-disabled reinstall and the current inactivity recheck. The remaining frontend npm dependency directory was not reproducible from the available offline cache. Preserve it until missing packages can be recovered and verified. Do not equate reported directory sizes with actual APFS space reclaimed; no original directories removed, no actual reclaimed bytes measured. Before any approved removal recheck visible handles, unique local changes/patches, full runtime/lifecycle reinstall requirements and recovery copy. Active checkout dim0-wave93-recovery preserved. Free space after disposable tests 5.10 GiB. See [exact metadata](cleanup-verification.json).
+3 candidates retain prior offline script-disabled install evidence plus current metadata checks, estimated 1.82 GiB. Runtime rebuilds and actual reclaimed space remain unverified. Frontend cache failure remains excluded. Current lsof observations do not prove future inactivity. No approved removal in this wave; repeat these checks immediately before any authorized removal, inspect unique local modifications and linked packages, and preserve a verified recovery copy where required. Free space 6.08 GiB. [Exact metadata](cleanup-recheck.json).
*** End Patch
