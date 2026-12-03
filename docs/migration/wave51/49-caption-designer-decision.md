# #49 — Reviewer decision, not a new layout

Existing pinned evidence from Wave46:
https://github.com/drunkod/dim0/blob/5890fca9/docs/migration/wave46/49-caption-review.md
Hosted artifacts at https://github.com/drunkod/dim0/actions/runs/47197719275:
- native-browser-canvas-caption-arrival-1: captions-after-both-arrival-orders.png and viewer-after-late-response.png. At 1192x756, 100%, C01/C02 title chrome remains separate from colored strip, approximately 12px clearance.
- native-browser-canvas-caption-edit-1: caption-growth-after-1192-light.png and caption-growth-after-430-dark.png. Mixed-script long title clips inside the card rather than overlapping the next strip. Floating assistant covers part of lower card in focused mobile screenshot; distinct from caption collision.
- native-browser-canvas-containment-1: multiline-canvas-1192.png, multiline-editor-1192.png, multiline-export-1192.png and 430 counterparts, metrics JSON.

Reviewer must decide whether multiline truncation and 12px clearance are acceptable in the original grid and mobile composition. Preserve free-canvas manually authored overlaps: no automatic reflow merely because a user intentionally overlaps cards. The old 68px outside caption reservation must not be reintroduced. No new engineering rerun or fabricated designer signoff. Original private grid was not recreated. Keep #49 open for human review.

Wave51 shared hosted gate runs new #117 request/session, #81 action and #48 ordinary paint journeys in one native build; preserve Wave50 and native-code gates.
