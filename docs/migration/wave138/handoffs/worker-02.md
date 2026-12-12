Typewriter packet 02; pinned main e3266f4054f976414bbbbcbf5ba75716fb425767
Issue https://github.com/drunkod/dim0/issues/49; authority #110 https://github.com/drunkod/dim0/issues/110. Existing implementation: https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/node-types/mini-app/view.tsx and https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/export/export-selection-image.ts . Prior evidence: https://github.com/drunkod/dim0/blob/5478860e/docs/migration/wave136/49-closeout-review.md . Wire both selection export handlers into the already specified helper. Keep ordinary shapes, existing applet snapshots, viewport export and export bounds unchanged.
This is the complete architect-authored literal change. The isolated workspace contains the exact baseline if replacing. Apply ONLY the following literal patch with apply_patch in current directory. Do not design, independently edit, read external files, build, test, install, use git or spawn agents. Stop on failure; never improvise. Integrator independently verifies bytes, SHA-256, mode and inventory before integration.
Manifest {"task_id": "wave138-02", "base_revision": "e3266f4054f976414bbbbcbf5ba75716fb425767", "files": [{"path": "webui/src/features/board/harness/export/export-selection-image.ts", "operation": "replace", "baseline_sha256": "3a2b2ebb8d2675840cc84a211f8aa0e7a0ff0187fc0ffac2da17abf0cf1db5f2", "expected_sha256": "aa422d3c6fc51ec8569a80789cdab671b8a116e46f7c47b17c885e234ae0297a", "mode": "0644"}], "deletions": []}
*** Begin Patch
*** Update File: webui/src/features/board/harness/export/export-selection-image.ts
@@
 import { snapshotApplet } from "@/features/applet/render/snapshot"

 import { blobToImage, canvasToBlob } from "../canvas/canvas-blob"
+import { appendMiniAppCaptionImages, captureMiniAppCaptions, overlayMiniAppCaptions } from "./mini-app-caption-export"


 // Must match what we pass to `exportSelection`, so the composited overlay lines up with the
@@
     assetCache: opts.assetCache,
   })
   const shotsPromise = domNodes.length > 0 && bbox ? captureAppletShots(domNodes, opts.onProgress) : Promise.resolve<AppletShot[]>([])
-  const [base, shots] = await Promise.all([basePromise, shotsPromise])
-  if (shots.length === 0 || !bbox) return base // nothing to composite
-
-  // The base's canvas top-left maps to world (bbox - padding); fill under each applet with the
-  // export background (or clear, in transparent mode) to hide the base's JSX-source text.
-  return compositeAppletsOverBase(base, shots, {
-    originX: bbox.x - EXPORT_PADDING,
-    originY: bbox.y - EXPORT_PADDING,
+  const captionsPromise = bbox ? captureMiniAppCaptions(nodes, EXPORT_SCALE) : Promise.resolve([])
+  const [base, shots, captions] = await Promise.all([basePromise, shotsPromise, captionsPromise])
+  if (!bbox) return base
+
+  // Keep the existing applet body compositor unchanged; then paint only
+  // native mini-app captions in their reserved chrome slots.
+  const originX = bbox.x - EXPORT_PADDING, originY = bbox.y - EXPORT_PADDING
+  const composed = shots.length ? await compositeAppletsOverBase(base, shots, {
+    originX,
+    originY,
     cssW: bbox.w + EXPORT_PADDING * 2,
     cssH: bbox.h + EXPORT_PADDING * 2,
     scale: EXPORT_SCALE,
     backgroundColor: opts.transparentBackground ? undefined : EXPORT_BG,
-  })
+  }) : base
+  return overlayMiniAppCaptions(composed, captions, originX, originY, EXPORT_SCALE)
 }


@@
     transparentBackground: opts.transparentBackground,
   })

-  const domNodes = selectedNodes(store).filter((n) => DOM_CAPTURE_TYPES.has(n.type))
-  if (domNodes.length === 0) return svg
-
-  // The harness renders each applet's `content` (its JSX SOURCE) as a `<text>` block; with
-  // auto-fit off it can be taller than the node box and overflow it, leaking source text
-  // above/below the composited image. Strip those blocks so nothing can leak, then overlay.
-  const cleaned = stripAppletSourceText(svg, domNodes.map((n) => n.content ?? ""))
-
-  const shots = await captureAppletShots(domNodes, opts.onProgress)
-  if (shots.length === 0) return cleaned
-
-  return injectAppletImages(
+  const nodes = selectedNodes(store)
+  const domNodes = nodes.filter((n) => DOM_CAPTURE_TYPES.has(n.type))
+  const bbox = unionRects(nodes.map(nodeAABB))
+  if (!bbox) return svg
+  const [shots, captions] = await Promise.all([
+    domNodes.length ? captureAppletShots(domNodes, opts.onProgress) : Promise.resolve([]),
+    captureMiniAppCaptions(nodes, EXPORT_SCALE),
+  ])
+
+  // Preserve the existing applet source stripping and compositing contract.
+  const cleaned = domNodes.length ? stripAppletSourceText(svg, domNodes.map((n) => n.content ?? "")) : svg
+  const composed = shots.length ? injectAppletImages(
     cleaned,
     shots.map(({ node: n, img }) => ({ x: n.x, y: n.y, w: n.w, h: n.h, angle: n.angle, href: img.src })),
     EXPORT_BG,
-  )
+  ) : cleaned
+  return appendMiniAppCaptionImages(composed, captions.map(({ placement, canvas }) => ({
+    placement, href: canvas.toDataURL("image/png"),
+  })), bbox.x - EXPORT_PADDING, bbox.y - EXPORT_PADDING)
 }


*** End Patch
