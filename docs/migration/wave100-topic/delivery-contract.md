# Wave100 topic correction delivery contract

Issue [#129](https://github.com/drunkod/dim0/issues/129). Failed hosted run [Wave63 topic mutation](https://github.com/drunkod/dim0/actions/runs/47550610680/job/145769200448), head ee56d8646935d53285adbf5ca19a7c993bcd71db. Original screenshot showed Remote description after successful v3 and exact replay; previous title assertion used substring and canonical read had not been reached. This does not establish a production root cause.

PR #223 exact head ba6f0bf7813286d1021fff998d34c71769800eea passed 71/71 and merged to main 6f60682331de76e291ef78eff9b7895eb1085bfb; integrator verified equal trees and retargeted #224 to main. Keep #224 owning the topic correction, compare intended diff from main and requalify exact changed head. No merge on incomplete checks. Preserve all prior Wave98 behavior.

Boundary contract: compare actual form title/raw description immediately before Save, first POST including version2 and request identity, canonical v3 before retry, exact replay, canonical read after replay and exact selected card. If divergence is proven, architect authors correction at first mismatched boundary; never replace failing visible check with timeout or accept stale text. Separate dialog, Jazz persisted transaction and actual selected-screen regressions verify each boundary. If the hosted failure is not reproducible locally, record that fact and do not invent root cause. Fresh hosted qualification required.

After topic correction qualifies locally, merge its exact head into downstream #225 (no force push), verify nonoverlapping diff, candidate-local Jazz schema resolution and prior Wave99 artifacts. Keep #225 draft until #224 merges and full checks qualify. Only integrator executes Git and tests.
