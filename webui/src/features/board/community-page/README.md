# Community Page pilot

Enable both `VITE_DIM0_JAZZ_CANVAS=1` and `VITE_DIM0_COMMUNITY_PAGE=1`. The latter is off by default. Switch to **Страница** from the current Jazz board's **Change view** menu. There is no separate route or data store.

## Bind the Page and its preview

In the current board layer, create one **Text** or **Rectangle** note with the exact title `DIM0 Community Page` and a body containing plain JSON. It stores only presentation references: local block IDs, existing Jazz entity IDs and field names, not copies of board data. The configuration note itself never appears among the page blocks. Replace the example ID with a real note ID:

```json
{
  "blocks": [
    { "blockId": "meeting", "entityId": "00000000000000000000000000000001", "fields": ["title"] },
    { "blockId": "details", "entityId": "00000000000000000000000000000001", "fields": ["title", "text"] }
  ]
}
```

Open **Страница** to see it; there is no Applet requirement. To preview that same composition on the board, designate one existing JSX Applet in the same layer:

```jsx
<Widget data={{ communityPage: true }}><div /></Widget>
```

- The order of `blocks` determines page order; arrows on the board are not required. Each `blockId` is unique within the page (1–64 ASCII letters, digits, hyphens or underscores). The pilot accepts 1–12 blocks.
- `entityId` identifies the saved note, not a particular occurrence. `fields` selects `title` (note label) and/or `text` (note body), each at most once, in display order. A title never appears just because another block selected it.
- Both the full page and the bound Applet render the same model from the current accepted board records. Removing a record drops **every** block that refers to it and leaves unrelated blocks in place. If no referenced notes remain, the page is empty. A malformed configuration or more than one configuration note in the current layer makes the page unavailable, with no JSX fallback. Multiple Applet declarations do not affect the native page; they make its preview unavailable.
- The first pilot is for a **closed board whose participants may read its contents**. Choosing fields controls presentation; it is **not** per-field authorization. A public or restricted-fields deployment needs server-side enforcement before delivering the records.
- Rendering, previewing and changing views never write a record. Normal authorized board writes still apply. Existing Applets without an explicit declaration are unchanged.

## Compatibility: existing Applet configurations

If there is no configuration note, the page still accepts the original Applet declaration with `{ blocks: [...] }`, or the older `{ noteIds: [...], linkIds: [...] }`. A valid legacy declaration can also preview an existing standalone page; the configuration note always controls its content. The older chain format requires 2–12 distinct note IDs, and one existing directed link from each note to the next. It retains the strict behavior of the original pilot: a missing note, missing link or mismatched link makes the entire chain unavailable. Use `blocks` for layouts that must remain visible after an individual note is removed. Do not mix the two declaration formats.

## Alternate template: performance queue («Очередь выступлений»)

1. Create a slide/frame on the current board layer. In the regular configuration note named
   `DIM0 Community Page`, use `{"template":"performance-queue","frameId":"<existing slide ID>"}`.
2. Inside the frame, create ordinary Text/Rectangle notes. The label is the performer's name.
   Begin the body with `Порядок: 2` on its own line. The rest is the visible description. Positive
   integers up to six digits are accepted. Notes without a rank, outside the frame, or of another
   type are not listed. Membership uses the saved centre of the note against the frame bounds.
3. Save and open **Change view → Страница**. The opted-in JSX Applet shows the same queue.
   Moving a note within the frame does not reorder it. Saving a different rank does; ties are broken
   by immutable entity ID. No IDs are entered for individual performers. The frame ID and the
   first line are pilot authoring conventions, not a visual template editor.

The registry in `view-registry.ts` defines selection and presentation for `cards` and
`performance-queue`. New selectors use the field-limited read port in `../view-data/fields.ts`,
not the raw Jazz payload, editor, or network. The transport publishes the accepted board snapshot
via `../view-data/confirmed-board.ts`. Both surfaces render the same projected blocks with
`participant-page.tsx`; a local draft is never input. Field selection is **not server security**.

## Native authoring on a private board

In **Change view → Доска → Настройка страницы**, an owner or editor chooses **Настроить страницу**, selects
existing notes/frames by name, sets displayed fields and moves blocks up or down.
Saving uses the existing versioned Jazz note API; a newer configuration is never
silently overwritten. If a configuration does not yet exist the UI writes the
same composition note described above. Catalogue uses a frame and an optional
title prefix. Ordinary Applet files and public endpoints are untouched.

The native **Страница** is read-only for owners, editors and viewers. Both bound
Applet sizes show the shared composition. Page no longer reads or writes the
browser-local “reverse order” / “hide descriptions” settings. MCP-driven
personal presentation is a separate work item, not enabled by this change.
The transfer UI below uses a versioned codec that excludes source data.

## Schedule and portable templates

Select **Расписание**, the frame by title, and an IANA display time zone (for
example `Asia/Yekaterinburg`). An ordinary note inside that frame starts with
`Начало: 2027-01-15T10:00:00+05:00`; an optional next line specifies
`Конец: 2027-01-15T13:00:00+05:00`. The remaining body is a human description.
Dates with no offset, invalid dates, reversed spans and undated notes are
excluded. The list sorts by actual start instant, then by immutable ID.
The displayed time zone does not change the stored timestamps.

In **Перенос шаблона**, copy the exported JSON and paste it at the destination.
The format includes view shape, explicit display zone for a schedule, and
relative slots; it excludes source data, permissions, and source entity IDs.
Check the document, choose matching notes or frame from the destination board,
and apply it to the form. Nothing is written until **Сохранить вид**. The first
version is a private-board workflow, not public sharing.

## Private chronicle pilot

Choose **Хроника**, a frame and an IANA time zone. Notes in the frame use
`Фаза: planned`, `Фаза: live` or `Фаза: archived` on their first line and
`Начало: <ISO with offset>` on line 2. Live/archived use `Старт: …` on line 3;
archived adds `Финиш: …` on line 4. The rest is an ordinary description. Use the
existing board editor to save a phase; clocks never advance it. The configuration
contains presentation metadata only and can be rebound like a schedule.

The new read projection is scoped to the current account and confirmed private
board/layer; no public route or permission override. It only returns the selected
title/text for eligible authored notes, their IDs/versions and the display zone.
Both the native Page and its opted-in Applet require this same approved result.
This projection does not add field-level authorization to the ordinary
collaborative board read API.

### Editing the existing event without editing metadata

On the private **Доска → Настройка страницы**, an owner/editor can choose **Изменить событие**, then select
an existing note by title from the configured frame. Enter local calendar times
in the displayed IANA zone; for a chronicle choose the phase explicitly and add
its required actual timestamps. A new nonexistent or ambiguous local date/time
is rejected instead of guessing. A previously saved offset stays the same if
the corresponding value was not edited.

This form writes the same note through the existing versioned Jazz command only
when explicitly saved. If the note, frame configuration, or current authority
changed, no stale write takes place. Old notes and templates are not migrated in
the background. Viewer/Page and Applet receive the saved result, not form input.
