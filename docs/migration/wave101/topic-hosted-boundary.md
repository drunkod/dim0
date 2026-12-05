# #129 / #224 hosted qualification boundary

At Wave101 inspection, #224 exact head b8ffe1668a2b5ac4d99f2639580b8d4a35e9ea9c targets main 6f60682331de76e291ef78eff9b7895eb1085bfb. 31/77 listed checks successful, none failed. The relevant fresh [topic mutation job](https://github.com/drunkod/dim0/actions/runs/47553823919/job/145779300772) was QUEUED; no hosted success or new divergence established. Prior failure belongs to ee56d864, not this exact head.

Wave100 already proved the exact form, POST expected v2, canonical v3 before and after replay, exact selected card in both Helium and local headless Chromium. Do not duplicate those local runs. If fresh hosted job fails, download its diagnostics/topic-mutation-boundary.json (synthetic fixture only), compare first divergent form/POST/canonical/card and correct only that boundary. No production changes on an unsupported guess. If fresh job passes, record exact head and job plus all remaining required check results; only integrator merges after complete qualification. #129 broader scope stays open.

References [Wave100 topic acceptance](../wave100-topic/acceptance.md), [#224](https://github.com/drunkod/dim0/pull/224), [#129](https://github.com/drunkod/dim0/issues/129).
