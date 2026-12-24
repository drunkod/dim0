import type { useCopy } from "@/i18n"

type Copy = ReturnType<typeof useCopy>["t"]
type LabelChoice = Readonly<{ id: string; title: string; bounds?: Readonly<{ x: number; y: number }> | null }>
export type ConfigurationChoice = LabelChoice & Readonly<{ kind: "note" | "frame" }>

const visibleKey = (text: string) => text.trim().replace(/\s+/g, " ").normalize("NFC")

function groupsBy<T>(items: readonly T[], keyOf: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return groups
}

/** Labels only: never change the option order, selected ID, canonical title or rank.
 * Distinguish peers in Board reading order; the ID is only an internal final tie-break.
 * Reserve placeholders and unique literal captions as well as generated captions.
 */
export function distinctChoiceLabels<T extends LabelChoice>(choices: readonly T[], options: {
  untitled: string
  reserved: readonly string[]
  ordinal: (index: number, count: number) => string
  detail?: (choice: T, title: string) => string
}) {
  const ordered = [...choices].sort((a, b) => (a.bounds?.y ?? 0) - (b.bounds?.y ?? 0) ||
    (a.bounds?.x ?? 0) - (b.bounds?.x ?? 0) || a.id.localeCompare(b.id))
  const boardIndex = new Map(ordered.map((choice, i) => [choice.id, i + 1]))
  const reserved = new Set(options.reserved.map(visibleKey))
  const titleOf = (choice: T) => visibleKey(choice.title) || options.untitled
  const titles = groupsBy(ordered, titleOf)
  const proposed = new Map(ordered.map(choice => {
    const title = titleOf(choice)
    const needsDetail = titles.get(title)!.length > 1 || reserved.has(visibleKey(title))
    return [choice.id, needsDetail && options.detail ? options.detail(choice, title) : title]
  }))
  const captions = groupsBy(ordered, choice => visibleKey(proposed.get(choice.id)!))
  const used = new Set(reserved)
  const labels = new Map<string, string>()
  // Unambiguous captions (including authored strings that look like generated
  // captions) remain intact. Later disambiguation must not collide with them.
  for (const [key, peers] of captions) {
    if (peers.length === 1 && !reserved.has(key)) {
      used.add(key)
      labels.set(peers[0].id, proposed.get(peers[0].id)!)
    }
  }
  for (const peers of captions.values()) {
    if (labels.has(peers[0].id)) continue
    for (const [i, choice] of peers.entries()) {
      const caption = proposed.get(choice.id)!
      let label = options.ordinal(i + 1, peers.length) + " · " + caption
      // A literal title can itself be the generated ordinal caption. Use the
      // stable position among all choices as a second qualifier; keep checking
      // the finite used set until the resulting name is unambiguous.
      const allChoicesOrdinal = options.ordinal(boardIndex.get(choice.id)!, ordered.length)
      if (used.has(visibleKey(label))) label = allChoicesOrdinal + " · " + caption
      while (used.has(visibleKey(label))) label = allChoicesOrdinal + " · " + label
      used.add(visibleKey(label))
      labels.set(choice.id, label)
    }
  }
  return labels
}

/** Same captions in the editor and import mapping; placeholders of both
 * controls are reserved so an authored title cannot imitate an empty choice. */
export function configurationChoiceLabels(choices: readonly ConfigurationChoice[], t: Copy) {
  const labels = new Map<string, string>()
  for (const kind of ["note", "frame"] as const) {
    const perKind = distinctChoiceLabels(choices.filter(choice => choice.kind === kind), {
      untitled: t("Untitled"),
      reserved: [t("Not selected"), ...(kind === "note"
        ? [t("Choose a note"), t("Note unavailable")]
        : [t("Choose a frame"), t("Frame unavailable")])],
      ordinal: (index, count) => t(kind === "note" ? "Note {{index}} of {{count}}" : "Frame {{index}} of {{count}}", { index, count }),
    })
    for (const [id, label] of perKind) labels.set(id, label)
  }
  return labels
}
