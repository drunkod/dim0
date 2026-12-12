# Native analyst stand: UX acceptance ledger

**Candidate scope:** 24 native Applet/story Sheet pairs, their navigators and shared console. No standalone application. This records local implementation and verification; isolated Mac deployment and browser evidence are separate.

## Per-view trace

Each row has a passing synthetic case using the native compiler and action interpreter. Model reload recreates the Applet from saved state; it does not prove Jazz persistence, physical reachability, rendered contrast, or an end-user journey.

| ID / priority | Manifest and story | Asserted behavior |
|---|---|---|
| 01 · P2 | [Applet](vlad-native-01.json) / [Story](user-stories/01-route.md) | One pressed step; separates simulated issue from the named colleague handoff. |
| 02 · P2 | [Applet](vlad-native-02.json) / [Story](user-stories/02-analyst-desk.md) | Active section explicit; named receipt and analyst Sheet; fact, hypothesis and manual check are distinct fields. |
| 03 · P2 | [Applet](vlad-native-03.json) / [Story](user-stories/03-analyst-queue.md) | Refusal stays visible after reopening another column; empty delivery is explained and release stays blocked. |
| 04 · P2 | [Applet](vlad-native-04.json) / [Story](user-stories/04-impact-map.md) | Named diagram, named evidence destination and twelve routes; map/list does not rebind. |
| 05 · P2 | [Applet](vlad-native-05.json) / [Story](user-stories/05-change-dossier.md) | Stale A is archival, never active; print refusal announced; explicit B starts fresh. |
| 06 · P1 | [Applet](vlad-native-06.json) / [Story](user-stories/06-shift-console.md) | Typo, whitespace and cancel/reload preserve A. Preview B locks decisions; only verified replacement resets dependent work; refusal survives. |
| 07 · P2 | [Applet](vlad-native-07.json) / [Story](user-stories/07-first-run.md) | Reversible draft actions separate from archive/refusal; cancel keeps the unfinished exercise; step status exposed. |
| 08 · P1 | [Applet](vlad-native-08.json) / [Story](user-stories/08-change-review.md) | ID mismatch pauses decisions and keeps A’s file, finding, criterion and return reason. Only confirmed B replaces it. |
| 09 · P2 | [Applet](vlad-native-09.json) / [Story](user-stories/09-decision-timeline.md) | Approval cannot silently erase a return reason; history distinguishes refusal, approval and completed handoff. |
| 10 · P2 | [Applet](vlad-native-10.json) / [Story](user-stories/10-run-register.md) | Selecting the same mode preserves manual file verification; changing mode clears it and exposes the new selection. |
| 11 · P2 | [Applet](vlad-native-11.json) / [Story](user-stories/11-decision-sheet.md) | Summary and detail distinguish draft/review/approved/refused without changing the common decision. |
| 12 · P1 | [Applet](vlad-native-12.json) / [Story](user-stories/12-work-notebook.md) | Trim-equivalent ID and cancel/reload keep completed work. Explicit replacement resets dependent stages, not refusal history. |
| 13 · P2 | [Applet](vlad-native-13.json) / [Story](user-stories/13-package-intake.md) | Unconfirmed source and missing isolation report different stops after reload; neither enables preparation. |
| 14 · P2 | [Applet](vlad-native-14.json) / [Story](user-stories/14-scoped-xml.md) | Names normalized include/exclude collisions and associates alert with fields; run guidance waits for a valid saved scope. |
| 15 · P2 | [Applet](vlad-native-15.json) / [Story](user-stories/15-edt-code-index.md) | All tabs identify A’s verdict separately from preview B; attaching B starts pending. |
| 16 · P1 | [Applet](vlad-native-16.json) / [Story](user-stories/16-evidence-boundary.md) | Whitespace, typo and cancel preserve source/finding/hypothesis; edits invalidate shared verification; explicit B starts fresh. |
| 17 · P2 | [Applet](vlad-native-17.json) / [Story](user-stories/17-artifact-choice.md) | Early invalid-ID feedback; correcting the draft retains evidence but does not transfer verification. |
| 18 · P1 | [Applet](vlad-native-18.json) / [Story](user-stories/18-request-trace.md) | Shows refused basis; tab, newline and no-break space do not count as remediation; changed evidence requires a new decision. |
| 19 · P1 | [Applet](vlad-native-19.json) / [Story](user-stories/19-signatory-print.md) | Local ID/mode verification is distinct from common approval. A → B → A is allowed for unrefused drafts, without carrying dependent evidence. |
| 20 · P2 | [Applet](vlad-native-20.json) / [Story](user-stories/20-cli-rehearsal.md) | Repeat with a note requires confirmation; cancel retains note/attempt; simulated codes 2/3 never obtain approval. |
| 21 · P1 | [Applet](vlad-native-21.json) / [Story](user-stories/21-testpilot-rehearsal.md) | Reason survives tab changes but does not transfer from mismatch 1 to 3; return requires a reason for the current mismatch set. |
| 22 · P1 | [Applet](vlad-native-22.json) / [Story](user-stories/22-vanessa-scenario.md) | Trailing whitespace and typo/reload keep print protocol, decision and handoff; invalid ID explained and replacement explicit. |
| 23 · P2 | [Applet](vlad-native-23.json) / [Story](user-stories/23-epf-erf-catalog.md) | One accessible pressed package kind; model verifies responsive grid declaration, not rendered card dimensions. |
| 24 · P2 | [Applet](vlad-native-24.json) / [Story](user-stories/24-comparison.md) | Each method has a selected heading and pressed state after restore; it does not grant common approval. |

**Model suites:** [01–06](test-ux-01-06.mjs) (7, two for 06); [07–12](test-ux-07-12.mjs) (6, plus projected source checks for 07–09); [13–18](test-ux-13-18.mjs) (6); [19–24](test-ux-19-24.mjs) (6, plus projected source checks for 19 and 22).

## Cross-cutting acceptance

| Finding | Implementation | Evidence / remaining acceptance |
|---|---|---|
| Canvas wrapper clipped actions and focus, including at 1440 | [enable-native-focus.py](enable-native-focus.py), [analyst-focus.tsx](analyst-focus.tsx), [analyst-focus.css](analyst-focus.css): natural-height native Applet inside a scroll owner; renderer paint containment retained; no second writer | [ux-layout-browser.mjs](ux-layout-browser.mjs): pointer hit, text bounds and Tab/Shift+Tab, including 05/06/19/22. Installed Helium: wheel and Tab/Shift+Tab on restored states; touch emulated on 07. Focus repair in [reveal-focus.mjs](reveal-focus.mjs) scrolls a partially visible field, not just its caret. This does not cover every state of every control. A page-width check alone is not acceptance. |
| At 430/320 the canvas or previous result covered instructions | Native focus surface on explicit isolated stand links, same Applet at readable size; compact five-file answer opens existing chat; history not erased | Installed Helium: 24 views × 1440/430/320; 116 unobscured eligible controls per width after vertical scrolling. [Navigation](ux-navigation-browser.mjs) checks the six Preview samples and report return. [Extra](ux-extra-browser.mjs) checks 07 at 125% root font and 23 cards at 320/430/900. |
| Preview B made the operator's bound A ambiguous | [console.jsx](console.jsx): mode, short and full ID, file count and live status; incompatible selection locks both decisions; cancel preserves step, explicit swap archives A and starts B fresh | [test-ux-console.mjs](test-ux-console.mjs) failed on old candidate, passed on new. Covers 0/1/2 receipts, 4/5, stale action guards, restored mismatch, explicit switch, approval archive and refused IDs. [board-qa.mjs](board-qa.mjs) workflow is the separate native persisted acceptance. |
| Typo or mere preview could erase work | Separate draft and bound IDs; explicit replacement and refusal rules in each affected view. Projection state remains authoritative | Passing named model cases; [ux-draft-browser.mjs](ux-draft-browser.mjs) verifies live state and reload for 06/08/12/16/18/19/21/22 on an isolated fixture. |
| Inconsistent terms and hidden navigation; arrow labels over text | [seed.mjs](seed.mjs) adds named catalogue shortcuts, named Sheet/Applet links at entry and a return path; keeps native arrows and moves their descriptions to the navigator. Reports open separately to retain the current Applet. | [verify-candidate.mjs](verify-candidate.mjs) reads 24 pairs and directed links and opens catalogue links; [story-browser.mjs](story-browser.mjs) exercises one UI action per pair, not every branch. Four report returns checked in navigation QA: 05, 06, 19, 22. Check a human handoff separately. |
| Selection/feedback conveyed only by color or low contrast | Pressed states (01/02/23/24 and console); step/status and errors; theme-aware foreground classes | Model inspects bound accessibility attributes. Parchment samples 05/07/15/17, light and dark: lowest sampled ratio 6.53:1; no screen-reader or WCAG-conformance claim. |
| Real outputs could be confused with manual verification or simulations | Named Python-run instruction, reports Sheet and common decision path; local rehearsal separate. Manual 10–12/20/21 verification is an operator's declaration, not server proof. | [board-qa.mjs](board-qa.mjs) runs independently confirm each command, verify report links and hash bytes (5+5); [test-projection.mjs](test-projection.mjs) verifies target parity, stale/partial/foreign inputs, atomic recovery and replay in model. |

## Run and interpret

~~~sh
# From this directory; Node 24+ and the pinned native checkout's dependencies.
export DIM0_APPLET_SOURCE=/absolute/native-repo/webui/src/features/applet
export DIM0_APPLET_VALIDATOR=/absolute/native-repo/integrations/patchboard/apps/server/src/generated/applet-validator.mjs
sh ./test-all.sh
node ./manifest-audit.mjs .
~~~

Local run: **25 view cases, the common console suite, 27 existing Applet regressions and projection regressions passed**. Manifest audit passed using an available generated Applet validator. See [README.md](README.md) for private fixture setup and environment. The browser scripts below are separate and must target only the new synthetic candidate with an isolated Helium session and native Jazz store:

~~~sh
node ./board-qa.mjs runs
node ./board-qa.mjs workflow
VLAD_STORY_RESET_QA=1 node ./ux-draft-browser.mjs
node ./ux-layout-browser.mjs
node ./verify-candidate.mjs
node ./story-browser.mjs
~~~

Record actual per-width, per-state and persistence outcomes separately. Do not equate opening an Applet with passing its full workflow. Python analyzes synthetic XML/BSL only. No real 1C/EDT/CLI/TestPilot/Vanessa or EPF/ERF execution, printing, external delivery, or user testing is claimed.
