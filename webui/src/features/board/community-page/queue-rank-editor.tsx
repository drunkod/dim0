import { useId, useMemo, useRef, useState, type FormEvent } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { useCopy } from "@/i18n"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { JazzCanvasApiError, patchJazzCanvasMarkdown } from "../jazz/jazz-canvas-api"
import { readConfirmedBoardProjection, type ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { parseQueueRank } from "./queue-rank"
import { prepareRankPatch, readQueueSource, type RankEditBase } from "./queue-rank-source"

type Props = { snapshot: ConfirmedBoardProjection; store: CanvasStore; canConfigure: boolean }
type Draft = { base: RankEditBase; selected: { id: string; version: number } | null; input: string }

export function QueueRankSection({ snapshot, store, canConfigure }: Props) {
  const { t } = useCopy()
  const hint = useId()
  const source = useMemo(() => canConfigure ? readQueueSource(snapshot) : null, [snapshot, canConfigure])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [notice, setNotice] = useState<"saved" | "changed" | "failed" | null>(null)
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)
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
    if (inFlight.current || !draft?.selected || parseQueueRank(draft.input) === null) return
    const ready = prepareRankPatch(snapshot, draft.base, draft.selected, draft.input,
      readConfirmedBoardProjection(store), useBoardAppStore.getState())
    if (!ready) { setNotice("changed"); return }
    inFlight.current = true
    setSending(true)
    setNotice(null)
    try {
      await patchJazzCanvasMarkdown(ready.boardId, ready.id, ready.version, crypto.randomUUID(), ready.patch, ready.accountId)
      setDraft(null)
      setNotice("saved")
    } catch (reason) {
      setNotice(reason instanceof JazzCanvasApiError && reason.status === 409 ? "changed" : "failed")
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
  return <form aria-label={t("Edit performance order")} onSubmit={submit}
    className="w-full min-w-0 max-w-full space-y-2 rounded border bg-background p-3 text-sm">
    <fieldset disabled={sending} className="min-w-0 space-y-2">
      <label className="block">{t("Performer")}
        <select className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" value={selectionChanged ? "" : draft.selected?.id ?? ""}
          disabled={configChanged} onChange={event => choose(event.target.value, draft.base)}>
          <option value="">{t("Choose a performer")}</option>
          {choices.map(item => <option key={item.id} value={item.id}>{item.title || t("Untitled")}</option>)}
        </select></label>
      <label className="block">{t("Performance rank")}
        <input className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" type="number" step={1} min={1} max={999999}
          aria-describedby={hint} value={draft.input} onChange={event => {
            setDraft({ ...draft, input: event.target.value }); setNotice(null)
          }} /></label>
      <p className="text-xs text-muted-foreground" id={hint}>{t("Enter a whole number from 1 to 999999.")}</p>
      <div className="flex flex-wrap gap-2"><button type="submit" className="rounded border px-2 py-1"
        disabled={!draft.selected || selectionChanged || configChanged || parseQueueRank(draft.input) === null}>{t("Save rank")}</button>
        <button type="button" onClick={() => { setDraft(null); setNotice(null) }}>{t("Cancel")}</button></div>
    </fieldset>
    {(notice === "changed" || selectionChanged || configChanged) &&
      <p role="alert">{t("The record changed. Your rank was not saved.")}</p>}
    {notice === "failed" && <p role="alert">{t("Could not save the rank. Your input is kept.")}</p>}
  </form>
}
