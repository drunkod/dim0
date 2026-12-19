# DIM0 #393 — static fixed-form inspect and SVG export

Research overlay, not an application PR. Source base: drunkod/dim0 8105f4fe0f640b93dfc1215a1a386b18d133e877.
Apply after research/393-effect-embedded-seam/embedded-seam.patch from be8ba1078598b59ae99c10a2fcdf9f070cf1d77b (SHA256 1699a3cf59b7bd5ee5325ad0e3f791438d52fea284b011b3f67c24224f04dc7a).
No change to the Effect version, state schema, canonical writes, or production renderer selection.

In an isolated disposable checkout with webui dependencies from lockfile and supplied headless Chromium:
1. Apply embedded-seam.patch, unpack this archive (qa/ at checkout root).
2. ln -s ../webui/node_modules qa/node_modules
3. QA_CHROME=/path/to/chromium; export QA_CHROME
4. node qa/build.mjs && node qa/run.mjs   # baseline: exit 1
5. git apply qa/fallback.delta.patch
6. node qa/build.mjs && node qa/run.mjs   # candidate: exit 0

Real AppletNodeView, AppletPanel Preview and exportSelectionSvgWithApplets, including hidden mount, snapDOM and decoded PNG embedded inside SVG. Test-double node lookup/chrome for the small surface, per-note local state adapter replaced with read/write counters; source editor tab omitted. No server, full board, user accounts or macOS/Helium tested. No external traffic. Real Chromium 158.0.8127.0 (headless). Exact six-case matrix in red.json and green.json.
Baseline: fixed board inactive host 0 reads, fixed inspect 1, hidden export 1. Mounted editor's synthetic unsaved content produced a different raster. Legacy inspect & hidden export each read once.
After: four fixed-form paths: 0 state reads/writes/deletes, zero controls or scripts in preview/export subtree; previously mounted editor now exports the identical static PNG as the off-board hidden form. Legacy inspection, read counts and exported raster unchanged. This tests static rendering, not confidential source redaction: generic harness may retain part of JSX text in a lower SVG layer under the opaque image. Do not copy its output as sanitized source. No deployment claim.
