# L20D — bike event location mapping (proposal)

Scope: source-grounded mapping notes for DIM0 community goal #397. This document describes the public `drunkod/bike-app` model at `90f89dba3ad13718119ead3791c0a5c7bbb06164` and DIM0 at `04284bf292393d901843ea8e73a8b3ede3350dce`. It proposes no runtime, persistence, or authorization changes.

## What the bike-app source actually establishes

- `src/store.js` has an `event` collection/state alongside `routes`. The store uses untyped JavaScript objects; it does not define an event record interface or schema.
- `src/pages/Map.vue`, `geoJson_Point_fromDb` (around line 751), creates a GeoJSON Point from `item.geo.long` and `item.geo.lat`. The map click path also reads `clicked_db.geo.lat/long`.
- Those coordinates are a point location. The source does not identify that point as the event's required meeting point: no meeting-location field, event-specific location contract, or requiredness rule was found.
- Route records follow a distinct path: `geoJson_LineString_fromDb` reads `geojson` and emits it as a GeoJSON Feature geometry (around line 775 onward). It is route geometry, not the event's meeting point.

Therefore the narrowest justified location correspondence is conditional: when a source record has `geo.lat` and `geo.long`, it can be represented as a point for display. Do not label or require that point as a meeting location based on this reference alone. Do not map the route's `geojson` geometry to a meeting point.

## DIM0 model at the exact base

DIM0's current community event editor models schedule/chronicle times in an EventDraft encoded in the body of an existing Jazz note. At this base, the draft fields are `phase`, `planned`, `end`, `started`, `finished`, and `description` (`webui/src/features/board/community-page/event-editor-codec.ts`). It has no typed meeting-location field. The community page projects existing records and their IDs; it does not define a second event store.

## Minimal mapping proposal

1. Preserve the existing Jazz event/note ID as the identity shared by board, organizer, and member projections, as required by #397.
2. Keep the existing event schedule fields mapped only to schedule fields. They do not imply a location.
3. For a future source-backed location projection, accept only an explicitly identified point location and preserve its point semantics. The bike-app reference currently supplies only the generic `geo.lat/long` shape; it does not support promoting it to an event meeting location or making it required.
4. Keep route geometry separate from point location. Do not infer a meeting point from the first/last route coordinate.
5. The missing prerequisite is a source contract identifying which event field denotes the meeting point and whether it is required. Until that is supplied, the minimal mapping for meeting location is “unmapped/unknown”; no parser, field, or storage is proposed here.

## Checks performed

- Read the #397 goal: one ride ID across views, organizer schedule updates, and view-only personal layout.
- Read bike-app merge commit `90f89dba3ad13718119ead3791c0a5c7bbb06164`, its recursive tree, `src/store.js`, and the point/line conversion methods in `src/pages/Map.vue`.
- Read DIM0 exact-base `event-editor-codec.ts` and `community-page/model.ts`.
- This is documentation only. No tests, runtime, data, authorization, CI, or deployment were touched.
