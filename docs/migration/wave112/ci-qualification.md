# Wave 112: hosted qualification contract

Baseline PR [#237](https://github.com/drunkod/dim0/pull/237) head `32a5963eaf88b914253bdaa0db5fb9e8be04869c`.
Do not modify that head while checks qualify. Record check conclusion, name and exact head;
do not infer failures from queued or incomplete jobs. The prior application typecheck
(`tsc -p tsconfig.app.json --noEmit`) passed. The separate `tsc -b` failed in unchanged
`webui/vite.config.ts` at lines 218 and 230, TS2304 self. Source: [.github/workflows/tests.yml](../../../.github/workflows/tests.yml) and [Makefile](../../../Makefile).
The hosted UI lint job invokes `make lint-ui`, which uses application typecheck and ESLint.
Desktop workflows/builds must be checked separately; do not conclude the full build is
qualified from that narrower lint result. No build configuration change belongs in this
wave unless actual hosted qualification demonstrates a blocker and the architect assigns it.

The integration PR targets the candidate branch until #237 is merged. Retarget only after
verifying the merge and preserving the same tested tree. Qualification requires the exact
head, passing relevant hosted checks, local functional proof and strict zero unexpected
legacy requests for the tested clean-start journey. Whole-product migration and live OCR
remain distinct requirements. This document states the procedure, not a completed CI result.
