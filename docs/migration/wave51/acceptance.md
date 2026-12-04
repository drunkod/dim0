# Wave 51 acceptance — global context, response actions, ordinary paint

## Integration and execution

- Initial implementation base: 5890fca94259348511c9dbd236847985a7d9499a. Original comparison: 1bf00bae37bf06234271b6e16e014f2395b3d335.
- PR #206 merged after 59/59 checks; main 73b323ab152663b9cb5259f3bc95a7cccd117b7d; verified merge tree 57d6a8185b0f941b68c65de34d8af6ee157f1958. 27 default native/MCP pairs, four conditional pairs.
- PR #207 retargeted to main and ancestry-only reconciled at 679cda43ecd94cda6dff6ccfa05b98cf2612bd54. The tree equals 5890fca9; its 60 hosted checks must qualify again. Wave 51 is a separate stacked draft, not a bypass of #207.
- Ten initial gpt-6-luna low exact-file workers, 15/15 authored files verified. Three further exact-file corrections: unnecessary assertion (lint), account-switch fixture locator/draft proof, bitmap measurement. See [specifications and hashes](handoffs/verified-packets.json).
- Native TypeScript exit 0; 70/70 focused Vitest tests (11 thread API, 7 web services, 50 agent loop, 2 confirmation dialog); targeted ESLint exit 0 after correction; node syntax checks on changed proof modules. Original local Chromium actions exit 0, corrected Helium global-only exit 0, corrected Helium overview-only exit 0.
- The [initial combined run](evidence/initial-closeout-result.json) exited 1: duplicate Sign out controls in the account-switch fixture. Its Jazz response-action journey passed. The first ordinary measurement confused detached bitmap raster scale with displayed font size and is superseded; the camera/layout journey itself passed. All corrected focused journeys passed separately; the final shared hosted wave51-closeout gate has not yet run to completion. The corrected fixture's expected foreign-thread HTTP 404 is not a failed acceptance assertion.

## #117 — explicit attachment, consent-gated fetch and session isolation

[Actual corrected browser result](evidence/global-result.json).

The global request has no implicit board or selection context. Explicit board_id attachment is sourced from the authenticated Jazz directory, authorized current descriptor and bounded full node page (12 rows; clipped title/body and serialized note budget; truncation disclosed; excludes executable source/assets). Read-only snapshot for the current model request, not persisted as attachment bytes in history. Removal clears the next request. No board mutation from attaching or fetching. Original board-linked chat could offer more functionality; this is intentionally a bounded read-only restoration, not a claim of full original write/tool/attachment parity.

Fetch uses the existing configured Jazz capability and existing confirmation store/dialog. Default tools empty; denied request count zero; allowed count one; real Jazz durable trace. Provider and fetch service scripted, not live inference/external fetch. In the same browser context, the original global tab remained mounted while normal sign-out/passkey login replaced the session in a sibling tab. A genuine unsent draft and held response were isolated from B, B could not read A's thread, and reauthenticated A's transcript remained exactly as committed before releasing the held response. The late answer was discarded rather than committed to either account. This is session replacement, not a dedicated account-switch toolbar.

## #81 — response-action comparison

Same scripted Markdown answer in original local-only Chromium and native Jazz Helium. [Original](evidence/original-actions-result.json), [Jazz](evidence/jazz-actions-result.json). Clipboard exact. Notify: 1 note, 0 links, 0 additional provider calls both. Mapify and Schemify: 2 notes and 1 link each; original uses 2 scripted model calls per action, current 1. Independent Viewer MCP reads all created IDs/versions and preceding objects remain unchanged. Actual clicks, not counting enabled buttons. Screenshots: [Notify original](evidence/original-action-Notify.png) / [Jazz](evidence/jazz-action-Notify.png), [Mapify original](evidence/original-action-Mapify.png) / [Jazz](evidence/jazz-action-Mapify.png), [Schemify original](evidence/original-action-Schemify.png) / [Jazz](evidence/jazz-action-Schemify.png). Original online backend and PDF/attachment interaction were not exercised (original local PDF control disabled); keep issue open until remaining acceptance is met.

## #48 — ordinary shape measurement

[Corrected actual canvas blit measurement](evidence/ordinary-shape-paint.json), [grouped-folder result](evidence/grouped-folder-result.json), [desktop](evidence/grouped-folder-desktop.png), [cold-reloaded mobile](evidence/grouped-folder-430-reloaded.png).

Canvas-harness core 0.2.1 (original lockfile also 0.2.1), renderer paintNodeContent returns when fontSizePx * env.zoom < MIN_READABLE_FONT_PX (3). Text-cache drawIntoNewCanvas raster scale is not camera scale. Corrected probe maps actual fillText bitmap identities to scene drawImage calls, normalizes by scene DPR and matches camera zoom and viewport; mobile cold reload excludes desktop samples. At desktop 1192x756, zoom .354992, six blits, Group/service/Alpha/Beta/Separate words, font ~5.68 CSS px. At 430x756, zoom .1382, scene stroke observed, zero text-bitmap blits; each 320x180 world rectangle projects to 44.224x24.876 CSS px. A 16 px world font projects to 2.2112 CSS px, below the existing threshold. All stored entities including group, links and versions unchanged after fit/reload. This is a genuine ordinary-card identity gap, not failed fitting. Existing Board contents list at zoom < .35 provides titles; custom title fallback uses minimum 72x34 CSS px, too large for these tiny cards. Keep current camera and node geometry; no renderer alteration or designer readability approval. Decide compact identifiers or another explicit overview presentation with designer rather than unbounded labels/overlaps.

## #128, #57/#59, #49

- [Widget authoring contract](128-widget-authoring-decision.md): historical raw HTML render/edit is qualified locally in Wave50; typed new widget generation remains a product choice, not silently enabled. No iframe sandbox expansion.
- [Live provider boundary](57-59-live-provider.md): no authorized provider key in inspected process environment; only presence checked. One real native model edit/readback remains open.
- [Caption review](49-caption-designer-decision.md): exact existing hosted capture references; no human sign-off or recreated private grid.

Do not close issues merely because this draft exists. #117 has a deliberately bounded restoration, #81 has a matched local baseline, #48 has a measured gap, #128 and #49 require product/designer decisions, #57/#59 require live provider acceptance.
