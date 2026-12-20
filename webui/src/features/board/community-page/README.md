# Community Page pilot

Enable both `VITE_DIM0_JAZZ_CANVAS=1` and `VITE_DIM0_COMMUNITY_PAGE=1`. The latter is off by default. Switch to **Страница** from the current Jazz board's **Change view** menu. There is no separate route or data store.

In the current board layer, designate one existing JSX Applet. Its source declares the ordered canonical IDs of existing **Text** or **Rectangle** notes and of the existing directed links between them. The IDs below are placeholders, not notes or links the feature creates:

```jsx
<Widget data={{ communityPage: {
  noteIds: ["00000000000000000000000000000001", "00000000000000000000000000000002", "00000000000000000000000000000003"],
  linkIds: ["00000000000000000000000000000004", "00000000000000000000000000000005"]
} }}><div /></Widget>
```

The first link must go from note 1 to 2, the second from 2 to 3. Other diagram arrows are not data bindings. If the declaration is missing, ambiguous or stale, the page is unavailable rather than showing a cached or partial copy. The Applet card, inspect preview and native page use the same participant renderer. The host supplies only the chosen note titles, bodies and stable IDs/versions. This is a bounded participant-view preview, not role impersonation or arbitrary data access. Updating a rendered record still uses the normal authorized board write; rendering, previewing or changing the view never writes it. Old Applets without this declaration are unchanged.
