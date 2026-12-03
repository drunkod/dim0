# Compact native assistant review

Issue #81. Pinned main b2dbc4c95a63a9bb29fef12d007ced4ce9bb7159. The merged compact result has four EN/RU 430/1192 px captures. At 430 px the disclaimer ends at y=660 and Board contents starts y=684, with hitSummary=true, pointerOpened=true, no overlap, settings accessible and drawer width 430. Desktop composer is 580 px wide, bottom 4 px, with drawer width 500. Source data: https://github.com/drunkod/dim0/blob/b2dbc4c95a63a9bb29fef12d007ced4ce9bb7159/docs/migration/wave44/evidence/compact-assistant.json. Hosted compact test: https://github.com/drunkod/dim0/actions/runs/47197719275/job/144580383980.

Reviewer files in native-browser-compact-assistant-1: compact-assistant-after-en-430.png, compact-assistant-after-ru-430.png, compact-assistant-open-after-en-430.png, compact-assistant-open-after-ru-430.png, compact-assistant-after-en-1192.png, compact-assistant-after-ru-1192.png.

The original issue evidence is desktop 1432 x 800, not a matched original 430 px capture. Do not label these screenshots an original-vs-current 430 comparison. Remaining matched review: missing-model disabled composer, original context/attachment affordances, independent Markdown answer-card actions and dismiss, full chat/settings shell. Keep #81 open until the functional differences are resolved or explicitly accepted. Model-service availability may legitimately differ; do not make unsupported functions look enabled.

Actual inspection: compact-assistant-after-en-430.png shows the disclaimer visibly above the Board contents disclosure; the original comparison screenshot is desktop-only. This supports the compact hit-target fix, not a matched original-mobile approval or complete chat parity.
