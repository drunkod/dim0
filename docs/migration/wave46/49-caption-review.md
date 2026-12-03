# Caption containment designer review

Issue #49. Pinned main b2dbc4c95a63a9bb29fef12d007ced4ce9bb7159. Hosted containment, caption-arrival and caption-edit gates passed. Review https://github.com/drunkod/dim0/actions/runs/47197719275 artifacts:
- native-browser-canvas-containment-1: multiline-canvas-1192.png, multiline-editor-1192.png, multiline-export-1192.png, multiline-metrics-1192.json, corresponding 430 files, contained-caption-1192.png and contained-caption-430.png.
- native-browser-canvas-caption-arrival-1: caption-before-neighbor.png, captions-after-both-arrival-orders.png, viewer-after-late-response.png.
- native-browser-canvas-caption-edit-1: caption-growth-before-1192-light.png, caption-growth-after-1192-light.png, caption-growth-before-430-dark.png, caption-growth-after-430-dark.png; caption-{applet,mini-app,sheet,widget,folder,document,code-sandbox}-{1192-light,430-dark}.png.

The new inside-chrome caption contract is documented in https://github.com/drunkod/dim0/blob/b2dbc4c95a63a9bb29fef12d007ced4ce9bb7159/docs/mcp/jazz-assistant-parity-audit.md; the old external caption reservation must not be reintroduced. Review multiline display/edit/export, delayed growth and adjacent rows separately. Manual overlaps remain user-authored free canvas behavior. Keep the issue open until designer-approved spacing and original-grid visual review; no designer approval has been received.

## Actual screenshot inspection (Wave 46)
At 1192 x 756 and 100% in captions-after-both-arrival-orders.png, C01 Configuration export and C02 BSL parser remain in the title chrome, with the colored status strips separately below (approximately 12 px clearance). At 430 px and 100% in caption-growth-after-430-dark.png, the long mixed-script title clips inside the grown card, not into the next strip. The floating assistant obscures part of the lower card in this focused-editing image; this is distinct from caption collision. Multiline metrics are from the hosted fixture, not a reconstruction of the original private grid. Designer spacing approval and original-grid visual comparison remain outstanding.
