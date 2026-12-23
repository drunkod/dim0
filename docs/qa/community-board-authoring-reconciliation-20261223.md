# DIM0 community shared authoring reconciliation (2026-12-23)

Source-only candidate based on verified native `da84d0b69bc93d3e441cef80b212754e4828b420` (Wave 9 `6a77764f`, official queue-rank fix #429, and native Page provider/consent/read/watch checkpoints). Imported only shared-authoring and schedule supplement work from `1170f5dd`/`2893ba4`: Board-only controls, updated E2E selectors, separately authored shared optional description, server-owned slot preservation under legacy writes and explicit versioned native command/receipt identity. Kept native Page lifetime-retirement hook, official queue rank, generated Jazz schema and OAuth contracts unchanged. No old private store, OAuth profile, personal poll or client bridge was imported from `085dcb1`; that work belongs to the active native/client tracks. No main merge or deployment.

## Acceptance matrix

| Condition | Evidence / state |
|---|---|
| Reserved optional description is available only through the dedicated Board writer; legacy ordinary full writes preserve or echo it, cannot claim or erase | Server policy node tests 6/6 (includes scope, config version, valid dates, long body, fingerprint); real Jazz command exercise pending |
| Field is absent with flag off; valid shared Page/Applet projection retains note ID, version, required text and the independently authored optional slot | Schedule projection node tests 4/4; React Page/Applet test written, runtime not yet run |
| No shared editor controls on any Page or Applet; Board authoring only for eligible editor on the active private board | Updated entry component and 8 E2E paths; browser not yet run |
| Native Page rank #429 and Page lifetime-retirement hooks preserved | Diff inspection; existing rank browser test not rerun |
| Existing native consent/schema/watch and private storage unchanged | Scoped Git path diff: no new OAuth, read/watch, schema or personal-store edits |
| Actual Jazz CAS + receipt / restart, old client PUT, two editors stale write, Applet and other Viewer invariance, client hiding only optionalDescription | Pending exact integrated native+client runner with pinned Jazz and frontend dependencies |

## Reproduction without restored dependencies

```
node --test integrations/patchboard/apps/server/src/community-view/schedule-supplement-policy.test.ts
node --input-type=module -e 'import {test} from "node:test"; import {checkScheduleSupplement} from "./webui/src/features/board/community-page/schedule-supplement.cases.ts"; checkScheduleSupplement(test)'
```

Run actual `test/community-schedule-supplement.test.mjs`, `test/account-native-patch-recovery.test.mjs`, scope-local Vitest (participant, event editor, preview controls, schedule), strict WebUI/server TypeScript and updated browser paths before enabling the flag. Adapters using #428 must filter the optional field only for the target native Page, keeping shared Applet and required meeting/time/body unchanged. The native Page HTTP entry stays disabled in the source base.

## Mac verification at exact code commit 19ba1809d2c623415b4428cec59b14aafe153a2b

Reused the existing Wave 9 WebUI dependencies in the isolated checkout; no dependency installation. Vitest participant-page, preview-control, schedule-supplement and event-editor: **27/27** after supplying an isolated Node --localstorage-file (initial 26/27 exposed only missing Node localStorage in the inherited rank test). Full WebUI TypeScript `tsc -p tsconfig.app.json --noEmit --incremental false`: **exit 0**. Git status clean before this documentation change. Actual Jazz command/CAS, backend strict types and browser E2E remain pending; do not activate the flag.
