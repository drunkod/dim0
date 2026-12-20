# Community Page pilot

Enable both `VITE_DIM0_JAZZ_CANVAS=1` and `VITE_DIM0_COMMUNITY_PAGE=1`. The latter is off by default. Switch to **Страница** from the current Jazz board's **Change view** menu. There is no separate route or data store.

## Bind the Page and its preview

In the current board layer, designate **one** existing JSX Applet. Its source holds only presentation references: local block IDs, existing Jazz entity IDs and field names. It does not store a copy of the note. For example, show the same **Text** or **Rectangle** note twice, once in brief and once in full (replace the example ID with a real note ID):

```jsx
<Widget data={{ communityPage: {
  blocks: [
    { blockId: "meeting", entityId: "00000000000000000000000000000001", fields: ["title"] },
    { blockId: "details", entityId: "00000000000000000000000000000001", fields: ["title", "text"] }
  ]
} }}><div /></Widget>
```

- The order of `blocks` determines page order; arrows on the board are not required. Each `blockId` is unique within the page (1–64 ASCII letters, digits, hyphens or underscores). The pilot accepts 1–12 blocks.
- `entityId` identifies the saved note, not a particular occurrence. `fields` selects `title` (note label) and/or `text` (note body), each at most once, in display order. A title never appears just because another block selected it.
- Both the full page and the bound Applet render the same model from the current accepted board records. Removing a record drops **every** block that refers to it and leaves unrelated blocks in place. If no referenced notes remain, the page is empty. A missing, malformed or ambiguous declaration makes the page unavailable.
- The first pilot is for a **closed board whose participants may read its contents**. Choosing fields controls presentation; it is **not** per-field authorization. A public or restricted-fields deployment needs server-side enforcement before delivering the records.
- Rendering, previewing and changing views never write a record. Normal authorized board writes still apply. Existing Applets without an explicit declaration are unchanged.

## Compatibility: existing note/arrow chains

Older Applets can continue declaring `{ noteIds: [...], linkIds: [...] }`. This format requires 2–12 distinct note IDs, and one existing directed link from each note to the next. It retains the strict behavior of the original pilot: a missing note, missing link or mismatched link makes the entire chain unavailable. Use `blocks` for layouts that must remain visible after an individual note is removed. Do not mix the two declaration formats.
