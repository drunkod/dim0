# Wave 51 ordinary-shape bitmap measurement correction
Issue https://github.com/drunkod/dim0/issues/48
Base https://github.com/drunkod/dim0/commit/5890fca9
Source: installed @canvas-harness/core dist/index.js.map, src/render/renderer.ts paintNodeContent and src/text/bitmap-cache.ts drawIntoNewCanvas. The first run's detached bitmap raster scale was incorrectly interpreted as displayed font size. The library skips content if fontSizePx * camera zoom < 3. Capture real text bitmap blits at actual camera zoom normalized to visible canvas DPR, verify desktop distinctive words, cold-reload 430px, verify scene strokes at restored mobile scale and record text blits and projected size. Keep canonical equality check; no renderer change.
STRICT PRINTING PRESS. Run only these literal commands. No builds/tests/commits/pushes.
Expected SHA256 1683a246c04d1cd89c70da2040833efc6b58331b539f79a32b839850958fbc92
/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/canvas-overview-edges-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/canvas-overview-edges-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/canvas-overview-edges-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/canvas-overview-edges-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/canvas-overview-edges-proof.mjs"
