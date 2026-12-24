import { useId, useMemo, useState, type FormEvent } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { translateCopy, useCopy } from "@/i18n"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { JazzCanvasApiError, patchJazzCanvasMarkdown } from "../jazz/jazz-canvas-api"
import { readConfirmedBoardProjection, type ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { parseQueueRank } from "./queue-rank"
import { distinctChoiceLabels } from "./choice-labels"
import { prepareRankPatch, rankMarkdownLimit, readQueueSource, type RankEditBase } from "./queue-rank-source"
import { awaitsRankProjection, blocksRankWrite, canRetryRankAttempt, matchesRankReceipt, rankAcknowledgement, sameRankScope, useQueueRankAttemptOwner, type QueueRankAttemptOwner, type QueueRankAttempt } from "./queue-rank-save"

type Props = { snapshot: ConfirmedBoardProjection; store: CanvasStore; canConfigure: boolean; owner?: QueueRankAttemptOwner }
type Draft = { base: RankEditBase; selected: { id: string; version: number } | null; input: string }

type Choice = NonNullable<ReturnType<typeof readQueueSource>>["choices"][number]
type Copy = ReturnType<typeof useCopy>["t"]

/** Labels aid selection only. Identity, sparse official ranks and write payloads are untouched. */
function choiceLabels(choices: readonly Choice[], t: Copy) {
  return distinctChoiceLabels(choices, {
    untitled: t("Untitled"),
    reserved: [t("Choose a performer")],
    ordinal: (index, count) => t("Card {{index}} of {{count}}", { index, count }),
    detail: (choice, title) => (choice.rank === null ? t("No rank assigned") : t("Rank {{rank}}", { rank: choice.rank })) + " · " + title,
  })
}

export function QueueRankSection({ snapshot, store, canConfigure, owner }: Props) {
  const { t, language } = useCopy()
  const hint = useId()
  const selectedHint = useId()
  const source = useMemo(() => canConfigure ? readQueueSource(snapshot) : null, [snapshot, canConfigure])
  const labels = useMemo(() => choiceLabels(source?.choices ?? [],
    (copy, values) => translateCopy(language, copy, values)), [source, language])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [notice, setNotice] = useState<"context" | "rejected" | "too-long" | null>(null)
  const standaloneOwner = useQueueRankAttemptOwner()
  const saveOwner = owner ?? standaloneOwner
  const attempt = saveOwner.attempt
  const localAttempt = attempt && sameRankScope(attempt, snapshot) ? attempt : null
  const sending = attempt?.kind === "pending"
  const unknown = localAttempt?.kind === "unknown" || localAttempt?.kind === "blocked"
  const needsFreshRead = notice === "rejected" || notice === "too-long" || blocksRankWrite(attempt, snapshot, draft?.selected?.id)
  if (!canConfigure || snapshot.publicRead || snapshot.nativeRole === "viewer" || (!source && !draft && !localAttempt)) return null
  const choices = source?.choices ?? []
  function choose(id: string, base: RankEditBase) {
    const choice = choices.find(item => item.id === id)
    setDraft({ base, selected: choice ? { id: choice.id, version: choice.version } : null,
      input: choice?.rank == null ? "" : String(choice.rank) })
    setNotice(null)
  }
  async function dispatch(pending: QueueRankAttempt, prior: QueueRankAttempt | null, retry: boolean) {
    try {
      const receipt = await patchJazzCanvasMarkdown(pending.boardId, pending.id, pending.version,
        pending.requestId, pending.patch, pending.accountId)
      if (!await matchesRankReceipt(receipt, pending)) throw new Error("Unverified rank receipt")
      if (saveOwner.change(pending, { ...pending, kind: "acknowledged", originalRetry: retry }) && !retry) setDraft(null)
    } catch (reason) {
      const conflict = reason instanceof JazzCanvasApiError && reason.status === 409 && reason.code === "Canvas version conflict"
      if (conflict && !retry) {
        // This command was sent and received a documented pre-write rejection.
        // Retain its own outcome on the scope owner, not the earlier receipt as
        // if that receipt proved this command saved. Keep the prior projection fence.
        if (saveOwner.change(pending, { ...pending, kind: "rejected",
          priorAcknowledged: rankAcknowledgement(prior) })) setNotice("rejected")
      } else {
        // A conflict during a repeat does not prove that the original failed.
        saveOwner.change(pending, { ...pending, kind: conflict ? "blocked" : "unknown" })
      }
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (notice === "rejected" || notice === "too-long" || !draft?.selected || parseQueueRank(draft.input) === null) return
    const live = readConfirmedBoardProjection(store)
    const prior = saveOwner.read()
    if (blocksRankWrite(prior, live, draft.selected.id)) return
    const ready = prepareRankPatch(snapshot, draft.base, draft.selected, draft.input, live, useBoardAppStore.getState())
    if (!ready) { setNotice("context"); return }
    // Validate the actual complete outgoing Markdown, not the clipped card
    // display or a hypothetical rewrite at a later revision during replay.
    // No new command ID or held attempt for an input known to exceed the cap.
    if (ready.patch.content_markdown.length > rankMarkdownLimit) { setNotice("too-long"); return }
    const pending: QueueRankAttempt = Object.freeze({ ...ready, patch: Object.freeze(ready.patch),
      rootId: snapshot.rootId, base: Object.freeze({ configuration: Object.freeze({ ...draft.base.configuration }) }),
      requestId: crypto.randomUUID(), input: draft.input, label: labels.get(ready.id) ?? "", kind: "pending" })
    if (!saveOwner.change(prior, pending)) return
    setNotice(null)
    await dispatch(pending, prior, false)
  }
  async function retryOriginal() {
    const original = saveOwner.read()
    const live = readConfirmedBoardProjection(store)
    if (!original || !canRetryRankAttempt(original, live, useBoardAppStore.getState())) return
    const pending: QueueRankAttempt = { ...original, kind: "pending" }
    if (!saveOwner.change(original, pending)) return
    setNotice(null)
    // The exact earlier request and rank, not whatever is now selected.
    await dispatch(pending, original, true)
  }
  const recovery = unknown && localAttempt ? <div className="space-y-2">
    <p role="alert" className="break-words">{t("Could not confirm the save. The original rank change is kept. Check the current rank on the Board before saving again.")} {t("Original rank: {{rank}} · {{performer}}", { rank: localAttempt.input, performer: localAttempt.label })}</p>
    {canRetryRankAttempt(localAttempt, snapshot, useBoardAppStore.getState()) ?
      <button type="button" className="rounded border px-2 py-1 text-sm" onClick={retryOriginal}>{t("Retry original rank save")}</button> :
      <p className="text-sm">{t("The original rank save cannot be verified in the current queue. Copy the original rank and reload the Board to check before a new change. The earlier outcome is still unknown.")}</p>}
  </div> : null
  // A verified receipt belongs to the Sheet's scope-owned attempt, even if
  // the editor closed during retry. The Board projection is a separate signal.
  const acknowledged = rankAcknowledgement(localAttempt)
  const waitingForProjection = awaitsRankProjection(acknowledged, snapshot)
  const rejected = localAttempt?.kind === "rejected" ? t("Rank {{rank}} for {{performer}} was sent, but the server rejected it.",
    { rank: localAttempt.input, performer: localAttempt.label }) : null
  const acknowledgement = acknowledged ? <p role="status">
    {t(acknowledged.originalRetry ? "The original rank save was confirmed."
      : draft || rejected ? "The previous rank save was confirmed." : "Order saved.")}
    {waitingForProjection && <> {t("Waiting for the current Board.")}</>}
  </p> : null
  // A retired queue must not retain an edit control or its empty-frame hint
  // merely because an earlier command has a receipt. Preserve unresolved
  // outcomes, including a confirmed write still waiting for projection.
  if (!source && !draft) return sending || unknown || waitingForProjection ? <div className="min-w-0 max-w-full">
    {acknowledgement}
    {rejected && <p role="alert">{rejected}</p>}
    {sending && <p role="status">{t("Saving…")}</p>}
    {recovery}
  </div> : null
  if (!draft) return <div className="min-w-0 max-w-full">
    <button type="button" className="rounded border px-2 py-1 text-sm" disabled={!choices.length || sending}
      aria-describedby={!choices.length ? hint : undefined}
      onClick={() => source && choose(choices.length === 1 ? choices[0].id : "", { configuration: source.configuration })}>
      {t("Edit performance order")}</button>
    {!choices.length && <p id={hint} role="status">{t("No performers in this frame.")}</p>}
    {acknowledgement}
    {rejected && <p role="alert">{rejected}</p>}
    {sending && <p role="status">{t("Saving…")}</p>}
    {recovery}
  </div>
  const selected = draft.selected
  const selectionChanged = !!selected && !choices.some(item => item.id === selected.id && item.version === selected.version)
  const configChanged = !source || source.configuration.id !== draft.base.configuration.id ||
    source.configuration.version !== draft.base.configuration.version
  const selectedLabel = !configChanged && !selectionChanged && selected ? labels.get(selected.id) : null
  let alert: string | null = null
  // Once a request was sent, a newer snapshot is not proof of this attempt's outcome.
  if (!sending && !unknown) {
    if (acknowledged && !notice) {
      if (configChanged || !choices.length) alert = t("The queue changed. Cancel and reopen from the current Board before entering a new rank.")
      else if (selectionChanged) alert = t("The performer changed. Select their current card before entering a new rank.")
    } else if (configChanged || !choices.length || notice === "context") alert = t("The current queue could not be verified. Your rank was not saved. Cancel and reopen the editor from the current Board.")
    else if (selectionChanged) alert = t("The performer changed or left the queue. Your rank was not saved. Select an available performer to load their current rank.")
    else if (notice === "rejected") alert = t("The server rejected the change. Your rank was not saved. Cancel and reopen the editor to see the current rank.")
    else if (notice === "too-long") alert = t("The note is too long to save this rank (limit: 16000). No rank change was sent. Choose another performer or a shorter number.")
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
            if (notice === "too-long") setNotice(null)
          }} /></label>
      <p className="text-xs text-muted-foreground" id={hint}>{t("Enter a whole number from 1 to 999999.")}</p>
      <div className="flex flex-wrap gap-2"><button type="submit" className="rounded border px-2 py-1"
        disabled={needsFreshRead || !draft.selected || selectionChanged || configChanged || parseQueueRank(draft.input) === null}>{t("Save rank")}</button>
        <button type="button" onClick={() => { setDraft(null); setNotice(null) }}>{t("Cancel")}</button></div>
    </fieldset>
    {(alert || rejected) && <p role="alert">{alert}{alert && rejected && " "}{rejected}</p>}
    {acknowledgement}
    {recovery}
  </form>
}
