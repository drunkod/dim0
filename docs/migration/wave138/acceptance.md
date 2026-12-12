# Wave 138 — independent mini-app caption export correction

Issue [#49](https://github.com/drunkod/dim0/issues/49). Pinned parent: e3266f4054f976414bbbbcbf5ba75716fb425767 (main after #246). This candidate does not depend on #247–261. Do not close #49 or advance the dependent stack on this local evidence alone.

## Contract

Both actual selection download paths paint the existing native mini-app caption from its stored label. One bounded bitmap uses the existing 80/16/8/24 chrome slot, theme colors, handwriting font, 14px type, measured ellipsis and node-centered rotation. No iframe access or geometry mutation, no new node fields; existing applet capture, ordinary shape insets and viewport export remain unchanged. The SVG embeds the bitmap and escaped full title in an explicit caption group. Existing source-body export behavior is not changed. The QA runner also admits existing #110 and Wave120 flags in installed Helium mode without entering unrelated UI branches; it does not change production authority.

## Qualification

Five parallel exact-byte GPT-6-Luna-low workspace-write packets; all five manifests verified against the pinned base, exact file bytes, file mode and exclusive output inventory before integration. Documentation packet copies normalize trailing whitespace in displayed patch context; the original executable packets remain in the local wave directory. [Packets](handoffs/) and [verification](verification.json).

Focused export tests 22/22 (6 new and 16 previous). Frontend typecheck, diff check and installed Helium rehearsal exit 0. No claim of live model use or comprehensive typography/design approval.

The actual context menu was used to download PNG and SVG at both widths. The rehearsal measures the title slot, strip ink and pixel differences, checks the full SVG title and embedded image, verifies persisted geometry/version and delayed iframe growth/camera invariance. The narrow selection menu is exercised via unobstructed real canvas hit targets. No application selection behavior was replaced.

| Viewport | PNG changed title pixels | SVG changed title pixels | Changes elsewhere |
| --- | ---: | ---: | ---: |
| 1192x756 light | 3714 | 3716 | 0 |
| 430x840 dark | 3689 | 3694 | 0 |

All four downloads 584x796 rendered pixels; strip ink spans x=13..245; caption contained in authored slot; no changed pixels in card body, gap, strip or outside. [Measured acceptance](acceptance-results.json). Raw PNG/SVG files and live screenshots retained in the MacBook's wave138-caption-main/helium evidence directory. Existing catalog views 404 and transient browser diagnostic messages were observed; export assertions completed successfully.

## Delivery gate

Independent PR against main, not a new dependent candidate. Required hosted checks, final main tree qualification and full issue acceptance/design verification remain mandatory. No #112/#113 implementation or historical import is claimed.
