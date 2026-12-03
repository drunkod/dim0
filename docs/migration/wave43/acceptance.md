# Wave 43 acceptance and implementation handoff

Pinned parent: [#199](https://github.com/drunkod/dim0/pull/199) at c0d32f51. Tested implementation candidate: 48f3c858ec9d57b6bb6ef4ed74698a43ddb3e3ea. Ten independent gpt-6-luna low-reasoning exact-copy packets (14 files), five exact-copy correction packets, one central integrator. All output hashes were checked. No worker-designed code, builds, tests, commits or merges.

## Production changes

- [#112](https://github.com/drunkod/dim0/issues/112): shared two-root-folder/one-existing-ordinary-note admission, allowing only the existing note parent to change. The server requires the exact acknowledged baseline, live destination placement and stable receipt; stale source/destination/note versions, other content changes, and unauthorized writes fail atomically. The browser created both folders and note through UI, applied a test-only persisted local operation in a second tab, lost both initial and tail responses, restarted twice, replayed and independently read the original note under its sole final parent. [Evidence](evidence/two-folder.json). The actual local move gesture is not implemented. General structural promotion of arbitrary graphs/assets/links and nested subpages remains open.
- [#131](https://github.com/drunkod/dim0/issues/131): bounded grouped deletion revision snapshot records the exact live peer membership, version, writer and payload fingerprints. Restore only if those peers remain unchanged; ordinary revision history is unchanged. Restored original note reached version 4, replay returned identical committed result, and independent Viewer read it. Edited or ungrouped peer refused without partial writes. [Evidence](evidence/grouped-revision.json). Complex/multiple-group, linked, nested/runtime restoration still requires separate acceptance.
- [#81](https://github.com/drunkod/dim0/issues/81): native narrow composer bottom offset changes from 56 to 96 px; original desktop and non-native layout unchanged. At 430x756 both EN/RU baseline pointer clicks were intercepted; both post-fix clicks opened Board contents, with a 24 px gap between disclaimer and summary. No-key settings/drawer remained accessible; desktop 1192x756 retained bottom=4 and 500 px drawer. [Before EN](evidence/compact-before-en-430.png) / [After EN](evidence/compact-after-en-430.png); [Before RU](evidence/compact-before-ru-430.png) / [After RU](evidence/compact-after-ru-430.png). [Before geometry](evidence/compact-before.json) / [After geometry](evidence/compact-after.json). This is the specific overlap fix, not the whole original-interface audit.

## Closure reviews (do not automatically close)

- [#116](https://github.com/drunkod/dim0/issues/116): original page reference/hover card source blobs match upstream 1bf00bae. Browser creation, reference deletion + Undo, exact child URL and independent Reader, cross-layer reference, stale rejection, rename, relocation, breadcrumbs/history and hover title/snippet before/after/reopen all passed. [Hover evidence](evidence/sheet-hover.json) and [Viewer-facing screenshot](evidence/sheet-hover-after-rename.png). The editor exposes reference removal, not a distinct child-entity deletion action; earlier server subtree-delete acceptance must not be conflated with an editor delete gesture. Keep #116 open until the user-facing deletion contract is accepted.
- [#123](https://github.com/drunkod/dim0/issues/123): local-only Sheet real paste of 64x48 PNG, exact canonical bytes/data URL, IndexedDB persistence, reopen and reload; zero upload requests. [Evidence](evidence/local-sheet-image.json). Combines Wave42 and earlier authenticated upload/downscale/revoke/independent reader/replay/offline evidence. Recommend closure review after merge under the owner's clean-start/no old database support direction. Historical file-reference import is deliberately not tested or claimed migrated.
- [#52](https://github.com/drunkod/dim0/issues/52): group two selected service cards in folder, preview with no writes, arrange commit, exact replay, ungroup, exact replay, reload. Independent Viewer camera unchanged, unrelated neighbor/links unchanged. Prior raster and mini-app growth checks re-executed. [Evidence](evidence/group-layout.json). Recommend closure review after merge for the typed operation contract; full 38-card architecture and design-review #48/#49 are separate.
- [#57](https://github.com/drunkod/dim0/issues/57): [eight unpaired registrations and reverse-direction classification](57-unpaired.md). 24 default model pairs and four conditional pairs remain the source inventory; no new model peer registration and no claim of complete live-provider parity.

## Verification

46 focused frontend tests; 31 real Jazz service tests, followed by 23 adoption/revision/attribution/retention tests (overlapping suites, not 54 distinct tests); frontend and server TypeScript checks passed. Seven final post-fix browser journeys passed: compact composer, note revision, two-folder adoption, local Sheet image, nested Sheet reference, group-layout geometry, prior one-folder nested adoption. Matched original composer baseline also completed. Existing 44 CI journeys retained; three new registrations (47 total). No hosted acceptance is claimed for this new head yet.

Corrections after initial integration: explicit CanvasPayload return annotation; two folder setup transitions (reset/reload and draw clear of the closing menu); real keyboard NodeSelection conditional; read-only stylesheet readiness after actual reload. No mutating action was retried to conceal failure. Frontend cache reuse was allowed only after exact test/server-only diff checks; baseline used prior Wave42 byte-equivalent frontend inputs. All raw logs, screenshots, manifests, specifications, worker outputs and correction hashes are retained on the MacBook under sashai-architect-handoffs/wave43-*.

## Evidence integrity

- compact-before.json: SHA256 32926d68566d416f8cb0f7aa256948adf0f0b56635fef6dbceba912c09350685
- compact-after.json: SHA256 375e96c38346f00efdc83456368407927b9ed28d4fdc6b5dea13f2ab78cd4db8
- two-folder.json: SHA256 36b3e9281d5a1b3d2b00bc249bcc00eda987e7a11551bb6aa22e1aefb0e5be4b
- grouped-revision.json: SHA256 4163ecb6e2e57987bf6e07eb052bc6fe186e369a6b3d96d321e96e26fac4454d
- local-sheet-image.json: SHA256 2861d408455fbbbe210fe81876445cebdca657fb64d719ba2c9a8bf98b65634d
- sheet-hover.json: SHA256 2479c84fd4c38299b9650650b23d82cfecc96bbf9990290b1d907464148d9c27
- group-layout.json: SHA256 503ea0f8538921146834f1fe604474880e0baef8251ec06deba6c8ee1765ead0
- compact-before-en-430.png: SHA256 167d6f205d6b43900c66e105dd807098cfd0ed3a32f43ee2d86ed0282b0f6bc2
- compact-after-en-430.png: SHA256 8e8ea79e881727dec0a7157ed644266f5161eff1f372f518c6bb296058a13c9e
- compact-before-ru-430.png: SHA256 49b46b80d0882f6d00dfc4cadca7455ee786cd8eef35a515c85f4383317e995c
- compact-after-ru-430.png: SHA256 fd28a47d765447a0b1d14491b28f25b569dda7731f5af976729afba55892396a
- sheet-hover-after-rename.png: SHA256 d1f3d2b4812fcd4abd40078d8afb05fb71088023258237fc0ffb1cc3ba19187b
