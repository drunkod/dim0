# Overview designer review

Issue #48. Pinned main b2dbc4c95a63a9bb29fef12d007ced4ce9bb7159. Hosted generation, overview-edges and presentation-camera passed: https://github.com/drunkod/dim0/actions/runs/47197719275/job/144580383869, https://github.com/drunkod/dim0/actions/runs/47197719275/job/144580383958, https://github.com/drunkod/dim0/actions/runs/47197719275/job/144580383757.

Review artifacts in the same run:
- native-browser-canvas-generation-1: desktop-overview.png, mobile-overview.png, desktop-resized.png, manual-reload.png, explicit-fit.png, reload-overview.png, deep-link.png, canvas-generation-result.json.
- native-browser-canvas-overview-edges-1: negative-disconnected-desktop.png, negative-disconnected-430.png, grouped-folder-desktop.png, grouped-folder-430.png, single-note.png.
- native-browser-presentation-camera-1: presentation-camera-overview.png, presentation-camera-overview-430.png, presentation-camera-en-430.png, presentation-camera-ru-430.png, presentation-camera-manual-restored.png.

These are actual hosted fixture captures, not the original nine-card private lab. Reviewer must inspect label/placeholder readability at low zoom and compare the original reproduction. Record the exact label, viewport and zoom if recognition fails; do not change authored world geometry. Keep #48 open until the visual decision and original scenario acceptance are recorded. No designer approval has been received.

## Actual screenshot inspection (Wave 46)
At 1192 x 756, desktop-overview.png (22.898% zoom) contains the nine nodes and five links within the usable viewport. At 430 x 756, mobile-overview.png (20.7513%) also fits the scene. But the three mini-app cards show indistinguishable monitor glyphs, not their authored titles: 01 Evidence workbench, 02 Configuration dependency graph, 03 Report & processor designer. The code card's title 04 Python configuration indexer is not readable either. At 14% in grouped-folder-430.png, note identities are also lost. Thus the fit geometry passes, but the low-zoom readability criterion is not met. The existing Board contents disclosure offers a textual fallback; it does not put identities on the cards.

The folder-scale run additionally captured a read-only folder at 15% after a reload: all seven applet placeholders were visible but unlabeled, while the actual applet content was not mounted. The one-shot center parameter is intentionally consumed (use-center-from-url.ts); do not infer missing data solely from the absence of an interactive DOM node. Keep this failure screenshot and the source-specific refocus/reload regression separate from camera persistence acceptance.

Next implementation boundary: show the canonical title in low-zoom custom-node placeholders when the projected card has enough room, using a readable screen-space size, clipped to its existing card; otherwise preserve the glyph and existing Board contents fallback. Never change stored coordinates, sizes, zoom rules, render high-zoom applets early, or obscure neighboring cards. Verify the actual nine-card lab, EN/RU 1192/430, small/overlapping/rotated cards, and independent designer acceptance. No designer sign-off.
