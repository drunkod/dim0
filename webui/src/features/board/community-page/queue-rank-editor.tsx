import { useId, useMemo, useRef, useState, type FormEvent } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { translateCopy, useCopy } from "@/i18n"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { JazzCanvasApiError, patchJazzCanvasMarkdown } from "../jazz/jazz-canvas-api"
import { readConfirmedBoardProjection, type ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { parseQueueRank } from "./queue-rank"
import { prepareRankPatch, readQueueSource, type RankEditBase } from "./queue-rank-source"

type Props = { snapshot: ConfirmedBoardProjection; store: CanvasStore; canConfigure: boolean }
type Draft = { base: RankEditBase; selected: { id: string; version: number } | null; input: string }

type Choice = NonNullable<ReturnType<typeof readQueueSource>>["choices"][number]
type Copy = ReturnType<typeof useCopy>["t"]

/** Labels aid selection only. Identity, sparse official ranks and write payloads are untouched. */
function choiceLabels(choices: readonly Choice[], t: Copy) {
  const groups = new Map<string, Choice[]>()
  for (const choice of choices) {
    const title = choice.title || t("Untitled")
    const group = groups.get(title)
    if (group) group.push(choice)
    else groups.set(title, [choice])
  }
  const labels = new Map<string, string>()
  for (const [title, group] of groups) {
    if (group.length === 1) { labels.set(group[0].id, title); continue }
    const byRank = new Map<number | null, Choice[]>()
    for (const choice of group) {
      const bucket = byRank.get(choice.rank)
      if (bucket) bucket.push(choice)
      else byRank.set(choice.rank, [choice])
    }
    for (const [rank, peers] of byRank) {
      const detail = rank === null ? t("No rank assigned") : t("Rank {{rank}}", { rank })
      // Card numbering is only a tie-break inside this name/rank, in reading order on the Board.
      peers.sort((a, b) => (a.bounds?.y ?? 0) - (b.bounds?.y ?? 0) ||
        (a.bounds?.x ?? 0) - (b.bounds?.x ?? 0) || a.id.localeCompare(b.id))
      peers.forEach((choice, index) => {
        const card = peers.length > 1 ? t("Card {{index}} of {{count}}", { index: index + 1, count: peers.length }) : null
        labels.set(choice.id, [card, detail, title].filter(Boolean).join(" · "))
      })
    }
  }
  return labels
}

export function QueueRankSection({ snapshot, store, canConfigure }: Props) {
  const { t, language } = useCopy()
  const hint = useId()
  const selectedHint = useId()
  const source = useMemo(() => canConfigure ? readQueueSource(snapshot) : null, [snapshot, canConfigure])
  const labels = useMemo(() => choiceLabels(source?.choices ?? [],
    (copy, values) => translateCopy(language, copy, values)), [source, language])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [notice, setNotice] = useState<"saved" | "context" | "rejected" | "unknown" | null>(null)
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)
  const needsFreshRead = notice === "unknown" || notice === "rejected"
  if (!canConfigure || snapshot.publicRead || (!source && !draft)) return null
  const choices = source?.choices ?? []
  function choose(id: string, base: RankEditBase) {
    const choice = choices.find(item => item.id === id)
    setDraft({ base, selected: choice ? { id: choice.id, version: choice.version } : null,
      input: choice?.rank == null ? "" : String(choice.rank) })
    setNotice(null)
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (inFlight.current || needsFreshRead || !draft?.selected || parseQueueRank(draft.input) === null) return
    const ready = prepareRankPatch(snapshot, draft.base, draft.selected, draft.input,
      readConfirmedBoardProjection(store), useBoardAppStore.getState())
    if (!ready) { setNotice("context"); return }
    inFlight.current = true
    setSending(true)
    setNotice(null)
    try {
      await patchJazzCanvasMarkdown(ready.boardId, ready.id, ready.version, crypto.randomUUID(), ready.patch, ready.accountId)
      setDraft(null)
      setNotice("saved")
    } catch (reason) {
      setNotice(reason instanceof JazzCanvasApiError && reason.status === 409 ? "rejected" : "unknown")
    } finally { inFlight.current = false; setSending(false) }
  }
  if (!draft) return <div className="min-w-0 max-w-full">
    <button type="button" className="rounded border px-2 py-1 text-sm" disabled={!choices.length}
      aria-describedby={!choices.length ? hint : undefined}
      onClick={() => source && choose(choices.length === 1 ? choices[0].id : "", { configuration: source.configuration })}>
      {t("Edit performance order")}</button>
    {!choices.length && <p id={hint} role="status">{t("No performers in this frame.")}</p>}
    {notice === "saved" && <p role="status">{t("Order saved.")}</p>}
  </div>
  const selected = draft.selected
  const selectionChanged = !!selected && !choices.some(item => item.id === selected.id && item.version === selected.version)
  const configChanged = !source || source.configuration.id !== draft.base.configuration.id ||
    source.configuration.version !== draft.base.configuration.version
  const selectedLabel = !configChanged && !selectionChanged && selected ? labels.get(selected.id) : null
  let alert: string | null = null
  // Once a request was sent, a newer snapshot is not proof of this attempt's outcome.
  if (!sending) {
    if (notice === "unknown") alert = t("Could not confirm the save. Your input is kept. Check the current rank on the Board before saving again.")
    else if (configChanged || !choices.length || notice === "context") alert = t("The current queue could not be verified. Your rank was not saved. Cancel and reopen the editor from the current Board.")
    else if (selectionChanged) alert = t("The performer changed or left the queue. Your rank was not saved. Select an available performer to load their current rank.")
    else if (notice === "rejected") alert = t("The server rejected the change. Your rank was not saved. Cancel and reopen the editor to see the current rank.")
  }
  return <form aria-label={t("Edit performance order")} onSubmit={submit}
    className="w-full min-w-0 max-w-full space-y-2 rounded border bg-background p-3 text-sm">
    <fieldset disabled={sending} className="min-w-0 space-y-2">
      <label className="block">{t("Performer")}
        <select className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" value={selectionChanged ? "" : draft.selected?.id ?? ""}
          aria-describedby={selectedLabel ? selectedHint : undefined} disabled={configChanged} onChange={event => choose(event.target.value, draft.base)}>
          <option value="">{t("Choose a performer")}</option>
          {choices.map(item => <option key={item.id} value={item.id}>{labels.get(item.id)}</option>)}
        </select></label>
      {selectedLabel && <p id={selectedHint} className="min-w-0 break-words text-xs text-muted-foreground">
        {t("Selected: {{performer}}", { performer: selectedLabel })}</p>}
      <label className="block">{t("Performance rank")}
        <input className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" type="number" step={1} min={1} max={999999}
          aria-describedby={hint} value={draft.input} onChange={event => {
            setDraft({ ...draft, input: event.target.value })
          }} /></label>
      <p className="text-xs text-muted-foreground" id={hint}>{t("Enter a whole number from 1 to 999999.")}</p>
      <div className="flex flex-wrap gap-2"><button type="submit" className="rounded border px-2 py-1"
        disabled={needsFreshRead || !draft.selected || selectionChanged || configChanged || parseQueueRank(draft.input) === null}>{t("Save rank")}</button>
        <button type="button" onClick={() => { setDraft(null); setNotice(null) }}>{t("Cancel")}</button></div>
    </fieldset>
    {alert && <p role="alert">{alert}</p>}
  </form>
}
