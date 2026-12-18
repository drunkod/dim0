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

The optional PNG `afterPaintNode` and SVG `mapNodeContent` hooks let the
selection exporter draw MiniApp captions at the same stacking position as their
native nodes. Callers that do not pass these hooks retain the original renderer.
The separate Applet snapshot compositor is not changed by these hooks.
