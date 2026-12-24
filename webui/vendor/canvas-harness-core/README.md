# SashAI canvas core integration

Temporary vendored MIT-licensed core from winlp4ever/canvas-harness at
f1478a8beb312c4676fcd05961d9c849f407aeb5, with the source changes in
upstream.patch. The local package preserves version 0.2.1 so the React and
sync-broadcast peer dependencies resolve the same core instance.

To rebuild from a clean upstream checkout at that revision: apply
upstream.patch with git apply, copy the root LICENSE to packages/core/LICENSE,
install with pnpm install --frozen-lockfile, run pnpm --filter @canvas-harness/core build,
then npm pack in packages/core. Replace the tarball and update its lockfile
integrity, verifying npm ci and npm ls @canvas-harness/core. Remove this vendor
dependency once a compatible upstream release contains the fixes.

SVG exports of padded shapes embed the rendered text bitmap with a plain title;
the surrounding shape remains vector. This is a deliberate fidelity trade-off,
not a claim that the text stays editable as SVG text.

### Local confirmed-Note presentation (0.2.1 vendor extension)

The renderer exposes `bindNodeContentPresentation(store, resolve)` for a synchronous
host-owned, local paint-only body text presentation. It retains the original
Node/type/content/geometry/version. The resolver is not an entitlement or a
new data source; keep shared serialization, editor, undo/history, and canonical
export unchanged. Return undefined for unrelated or invalid notes; blank source,
throwing or non-string/blank presentation also fall back to canonical content.
All renderers using one CanvasStore share its one active binding. Rebind on
scope/source/locale changes, release on unmount, and guard actual current
confirmed account/board/root and record identity in the consuming host. An old
release cannot remove its replacement. Do not store localized text in the Node.

Reproducible cloud build checked on Node 22.23.1 / Corepack 0.34.6 / pnpm 9.15.0,
exact upstream commit f1478a8beb312c4676fcd05961d9c849f407aeb5/tree
ebf9f2de8f01cf4cf79332421a09aa6a5a694a6e and frozen upstream lock.
In a clean upstream checkout apply the combined upstream.patch and keep the
upstream lock/package manifests unchanged. Copy root LICENSE to packages/core/LICENSE.
Use the upstream pinned package manager, not DIM0's WebUI dependency tree:

```sh
corepack pnpm --version # exactly 9.15.0
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 corepack pnpm --filter '@canvas-harness/core...' install --frozen-lockfile
corepack pnpm --filter @canvas-harness/core exec vitest run tests/node-content-presentation.test.ts tests/shape-text-insets.test.ts
corepack pnpm --filter @canvas-harness/core build
corepack pnpm --filter @canvas-harness/core typecheck
(cd packages/core && npm pack --ignore-scripts)
```

The previous vendor tarball was rebuilt byte-for-byte before this extension.
Package name/version remains @canvas-harness/core@0.2.1, package.json unchanged.
The source-qualified candidate tarball and combined patch are tied together by
the following checksums:
- canvas-harness-core-0.2.1.tgz SHA256 9b8dd9306adc51b69e09bced17c8bf86aac33d4dc5b767b4602d3d8140829a1c
- SHA512 SRI sha512-I6eNrGPj3GgDeckhso2bs+oyG4kjLbtALgzL0FGRJdEtcj9EJRwIYjEFvbqrWudAtCmBCv+D9nmVdp6pw//JCg==
- upstream.patch SHA256 e2ca0b3d8fad18c456d107c0705ecb10b9b96fe7aa34cf2349f0c40104a547f6

Replace the tar and patch together only in a dedicated DIM0 integration branch.
The WebUI npm lock is a local file dependency: update only the `integrity`
entry of `packages["node_modules/@canvas-harness/core"]` to the exact SHA512 SRI.
Verify `npm ci` / `npm ls @canvas-harness/core` resolve one 0.2.1 core and unchanged
ordinary dependencies; do not silently regenerate unrelated lock entries.
Upstream pure tests/build/strict and ESM/CJS export are qualified; browser
renderer pixels and DIM0 consumer behavior require separate real acceptance.
