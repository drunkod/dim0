# Local WebUI dependency correction

The Wave 72 baseline used webui/node_modules as a symlink to the older dim0-wave10-107 worktree. Its package tree mixed npm and pnpm resolutions: @tiptap/core 3.22.4 and @tiptap/react 3.35.1, while the tracked package-lock.json requires both 3.22.4. The full typecheck failed in 20 paths. Do not paper over these diagnostics with casts, skipLibCheck, or lockfile modifications.

An isolated npm ci --prefer-offline --no-audit --no-fund against the pinned package.json, package-lock.json and local vendor tarball returned exit 0. The installed Tiptap versions are now both 3.22.4. npm ran on Node 26 and emitted the project's Node-engine warning and default install-script warnings; no approval or permission settings were changed. Full tsc and targeted lint ran under installed Node 22.23.2. The exact clean dependency directory was moved into this worktree's ignored webui/node_modules, leaving the old worktree untouched. The original symlink is preserved at /tmp/sashai-wave73.SdUQlP/original-webui-node-modules; its target was /Users/test/work/patchwork/dim0-wave10-107/webui/node_modules. No tracked manifest or lockfile changed.

Reproduce with Node 22 and npm ci in a dedicated local worktree, not a symlink to a mixed package installation. Hosted CI must still perform its own clean install and all required checks.
