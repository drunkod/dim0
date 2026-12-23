import { useCallback, useMemo, useRef, useState } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { useCanvasStore } from "@canvas-harness/react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { useCopy } from "@/i18n"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { JazzCanvasApiError, loadJazzCanvas, patchJazzCanvasMarkdown, patchJazzScheduleSupplement, writeJazzNote } from "../jazz/jazz-canvas-api"
import { readConfirmedBoardProjection, useConfirmedBoardProjection, type ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { configurationId, configurationTitle, readAuthoring, readEventEditor, sameConfiguration, validatedBody, type AuthoringState } from "./authoring"
import { CommunityEventEditor } from "./event-editor"
import { CommunityPreviewControl } from "./preview-control"
import { scheduleFieldPatch } from "./schedule-supplement"
import { scheduleSupplementEnabled } from "./schedule-supplement-flag"
import { QueueRankSection } from "./queue-rank-editor"
import { CommunityViewBuilder, type CommunityViewDraft } from "./view-builder"
import { reconcileFirstPageSave, type FirstPageSave } from "./first-save-reconciliation"
import { FirstPageSaveOutcomeUnknown, saveFirstPageWithReceipt, type BoardFirstCreateCapabilityState } from "./first-save-ui"

/** Mount only in Board chrome; the authority for all writes is still the existing Jazz service. */
export function CommunityBoardAuthoring({ firstCreateCapability }: { firstCreateCapability?: BoardFirstCreateCapabilityState } = {}) {
  const store = useCanvasStore()
  const snapshot = useConfirmedBoardProjection(store)
  const boardId = useBoardAppStore(s => s.boardId)
  const rootId = useBoardAppStore(s => s.rootId)
  const role = useBoardAppStore(s => s.boardRole)
  const visibility = useBoardAppStore(s => s.boardVisibility)
  const writable = useBoardAppStore(s => s.canEdit)
  if (!writable || visibility !== "private" || (role !== "owner" && role !== "member") ||
      !snapshot || snapshot.publicRead || snapshot.boardId !== boardId || snapshot.rootId !== (rootId ?? null)) return null
  return <AuthoringSheet key={JSON.stringify([snapshot.accountId, snapshot.boardId, snapshot.rootId])}
    store={store} snapshot={snapshot} firstCreateCapability={firstCreateCapability} />
}

type Props = { snapshot: ConfirmedBoardProjection; store: CanvasStore; firstCreateCapability?: BoardFirstCreateCapabilityState }
type AcknowledgedConfig = Readonly<{ id: string; version: number }>
function awaitingConfigProjection(authoring: AuthoringState, acknowledged: AcknowledgedConfig | null): boolean {
  const current = authoring.current
  return acknowledged !== null && current !== null && current.id === acknowledged.id && current.version < acknowledged.version
}

function AuthoringSheet({ store, snapshot, firstCreateCapability }: Props) {
  const { t } = useCopy()
  const [open, setOpen] = useState(false)
  // The sheet may close while a response is outstanding. Keep its exact
  // first-create evidence on the account/Board/layer-keyed owner, not the form.
  const firstSaveRef = useRef<FirstPageSave | null>(null)
  const [firstSave, setFirstSaveValue] = useState<FirstPageSave | null>(null)
  // Keep only the acknowledged identity/version on this account/Board/layer owner.
  // The returned payload never becomes a confirmed Board projection.
  const acknowledgedConfigRef = useRef<AcknowledgedConfig | null>(null)
  const [acknowledgedConfig, setAcknowledgedConfig] = useState<AcknowledgedConfig | null>(null)
  const readAcknowledgedConfig = useCallback(() => acknowledgedConfigRef.current, [])
  const acknowledgeConfig = useCallback((next: AcknowledgedConfig) => {
    const previous = acknowledgedConfigRef.current
    if (previous?.id === next.id && previous.version >= next.version) return
    acknowledgedConfigRef.current = next
    setAcknowledgedConfig(next)
  }, [])
  const draftRef = useRef<CommunityViewDraft | null>(null)
  const draftGeneration = useRef(0)
  const retainDraft = useCallback((draft: CommunityViewDraft) => { draftRef.current = draft; draftGeneration.current++ }, [])
  const readRetainedDraft = useCallback(() => draftRef.current, [])
  const captureDraftGeneration = useCallback(() => draftGeneration.current, [])
  const clearDraft = useCallback((generation: number) => {
    if (draftGeneration.current === generation) draftRef.current = null
  }, [])
  const readFirstSave = useCallback(() => firstSaveRef.current, [])
  const setFirstSave = useCallback((next: FirstPageSave | null) => {
    firstSaveRef.current = next
    setFirstSaveValue(next)
  }, [])
  const closeAfterFocus = useCallback(() => setOpen(false), [])
  return <Sheet open={open} onOpenChange={setOpen}>
    <SheetTrigger className="rounded border bg-background px-2 py-1 text-sm">{t("Page settings")}</SheetTrigger>
    <SheetContent side="right" className="w-[min(94vw,42rem)] overflow-y-auto"
      onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation() }}>
      <SheetHeader><SheetTitle>{t("Page settings")}</SheetTitle></SheetHeader>
      {open && <BoardControls store={store} snapshot={snapshot} onPreviewFocus={closeAfterFocus}
        firstSave={firstSave} readFirstSave={readFirstSave} setFirstSave={setFirstSave}
        firstCreateCapability={firstCreateCapability} readRetainedDraft={readRetainedDraft}
        retainDraft={retainDraft} captureDraftGeneration={captureDraftGeneration} clearDraft={clearDraft}
        acknowledgedConfig={acknowledgedConfig} readAcknowledgedConfig={readAcknowledgedConfig} acknowledgeConfig={acknowledgeConfig} />}
    </SheetContent>
  </Sheet>
}

function BoardControls({ snapshot, store, firstCreateCapability, onPreviewFocus, firstSave, readFirstSave, setFirstSave,
  readRetainedDraft, retainDraft, captureDraftGeneration, clearDraft,
  acknowledgedConfig, readAcknowledgedConfig, acknowledgeConfig }: Props & {
  onPreviewFocus: () => void
  firstSave: FirstPageSave | null
  readFirstSave: () => FirstPageSave | null
  setFirstSave: (value: FirstPageSave | null) => void
  readRetainedDraft: () => CommunityViewDraft | null
  retainDraft: (value: CommunityViewDraft) => void
  captureDraftGeneration: () => number
  clearDraft: (generation: number) => void
  acknowledgedConfig: AcknowledgedConfig | null
  readAcknowledgedConfig: () => AcknowledgedConfig | null
  acknowledgeConfig: (value: AcknowledgedConfig) => void
}) {
  const { t } = useCopy()
  const [editing, setEditing] = useState<AuthoringState | null>(null)
  const [eventSource, setEventSource] = useState<{ base: AuthoringState; editor: NonNullable<ReturnType<typeof readEventEditor>> } | null>(null)
  const uncertainSupplement = useRef<{ id: string; version: number } | null>(null)
  const latest = useMemo(() => readAuthoring(snapshot), [snapshot])
  const awaitingProjection = awaitingConfigProjection(latest, acknowledgedConfig)
  const eventEditor = useMemo(() => readEventEditor(snapshot, latest), [snapshot, latest])
  const choices = useMemo(() => Array.from(latest.data.rows(), row => ({
    id: row.id, kind: row.type, title: row.fields(["title"])[0]?.value || "",
  })), [latest])
  const currentAuthoringScope = () => {
    const current = readConfirmedBoardProjection(store)
    const state = useBoardAppStore.getState()
      if (!current || current.publicRead || current.boardId !== snapshot.boardId ||
          current.accountId !== snapshot.accountId || current.rootId !== snapshot.rootId ||
          state.boardId !== snapshot.boardId || (state.rootId ?? null) !== snapshot.rootId ||
          state.viewMode !== "board" || !state.canEdit || state.boardVisibility !== "private" || (state.boardRole !== "owner" && state.boardRole !== "member"))
        throw new Error(t("Configuration access or the active board changed."))
    return current
  }
  const saveConfig = async (config: unknown) => {
    if (!editing) return
    const base = editing
    const generation = captureDraftGeneration()
    const prior = readFirstSave()
    if (prior && (prior.state !== "retry-ready" || base.current))
      throw new Error(t("Save not confirmed. Check the saved page before trying again."))
    const stillCurrent = () => {
      const authoring = readAuthoring(currentAuthoringScope())
      if (awaitingConfigProjection(authoring, readAcknowledgedConfig()))
        throw new Error(t("Loading…"))
      if (!sameConfiguration(base, authoring)) throw new Error(t("Someone changed the configuration on the board. Close it and open it again."))
      const body = validatedBody(config, authoring)
      if (!body) throw new Error(t("Check the selected notes, fields and frame."))
      return body
    }
    const { boardId, rootId, accountId } = snapshot
    try {
      if (base.current) {
        const content_markdown = stillCurrent()
        const receipt = await patchJazzCanvasMarkdown(boardId, base.current.id, base.current.version, crypto.randomUUID(),
          { content_markdown }, accountId)
        if (receipt.id !== base.current.id || receipt.boardId !== boardId ||
            receipt.previousVersion !== base.current.version || !Number.isSafeInteger(receipt.version) ||
            receipt.version !== base.current.version + 1)
          throw new Error(t("Could not verify the saved page. Your input is still in the form."))
        acknowledgeConfig({ id: receipt.id, version: receipt.version })
      } else {
        const id = await configurationId(boardId, rootId)
        const body = stillCurrent()
        try {
          await saveFirstPageWithReceipt({
            scope: { accountId, boardId, rootId }, id, markdown: body, prior,
            read: readFirstSave, retain: setFirstSave, capability: firstCreateCapability,
            requestId: () => crypto.randomUUID(),
            beforeDispatch: stillCurrent,
            legacy: () => writeJazzNote(boardId, {
              id, title: configurationTitle, markdown: body,
              x: 0, y: 0, note_type: "text", parent_id: rootId,
            }, accountId),
          })
        } catch (error) {
          if (error instanceof FirstPageSaveOutcomeUnknown)
            throw new Error(t("Save not confirmed. Check the saved page before trying again."))
          throw error
        }
      }
      clearDraft(generation)
    } catch (error) {
      if (error instanceof JazzCanvasApiError && error.status === 409)
        throw new Error(t("The configuration changed in another window. Your input was not submitted again."))
      throw error
    }
  }
  const checkFirstSave = async () => {
    const pending = readFirstSave()
    if (!pending || pending.state === "pending") throw new Error(t("Save not confirmed. Check the saved page before trying again."))
    currentAuthoringScope()
    // Explicit ordinary authenticated full Board read, never a cached or private Page projection.
    const fresh = await loadJazzCanvas(snapshot.boardId, snapshot.accountId)
    currentAuthoringScope()
    if (readFirstSave() !== pending) throw new Error(t("Configuration access or the active board changed."))
    const checked = reconcileFirstPageSave(snapshot, fresh, pending)
    if (!checked) throw new Error(t("Could not verify the saved page. Your input is still in the form."))
    if (checked.result === "matching") {
      setFirstSave(null)
      // Do not reset the builder: a newer unsent draft may still be open.
      setEditing(checked.authoring)
      return t("The page was saved. Your latest input is still in the form.")
    }
    if (checked.result === "absent") {
      setFirstSave({ ...pending, state: "retry-ready" })
      return t("The page was not found. Only retry the original input; the earlier outcome is still uncertain.")
    }
    setFirstSave({ ...pending, state: "conflict" })
    return t("A different configuration is saved. Copy your input and reload before editing again.")
  }
  const saveEvent = async (id: string, version: number, content_markdown: string, supplement?: string | null) => {
    const current = readConfirmedBoardProjection(store)
    const state = useBoardAppStore.getState()
    if (!eventSource || !current || current.publicRead || current.boardId !== snapshot.boardId ||
        current.accountId !== snapshot.accountId || current.rootId !== snapshot.rootId ||
        state.boardId !== snapshot.boardId || (state.rootId ?? null) !== snapshot.rootId ||
        state.viewMode !== "board" || !state.canEdit || state.boardVisibility !== "private" || (state.boardRole !== "owner" && state.boardRole !== "member"))
      throw new Error(t("Event editing access or the active board changed."))
    const authoring = readAuthoring(current)
    if (!sameConfiguration(eventSource.base, authoring))
      throw new Error(t("The frame or view settings changed. Close the form and open it again."))
    const selected = readEventEditor(current, authoring)?.choices.find(item => item.id === id)
    if (!selected || selected.version !== version) throw new Error(t("Someone changed the event on the board. Your input is still in the form."))
    if (uncertainSupplement.current?.id === id && uncertainSupplement.current.version === version)
      throw new Error(t("Save not confirmed. Copy your changes and reload the board to check the saved event before trying again."))
    if (content_markdown.length > 16_000 && (supplement === undefined || content_markdown !== selected.markdown)) throw new Error(t("The description is too long."))
    try {
      if (supplement !== undefined) {
        if (!scheduleSupplementEnabled || current.rootId !== null || eventSource.editor.template !== "schedule" || !authoring.current)
          throw new Error(t("Event editing access or the active board changed."))
        try {
          await patchJazzScheduleSupplement({
            board_id: current.boardId, entity_id: id, expected_version: version, request_id: crypto.randomUUID(),
            config_id: authoring.current.id, expected_config_version: authoring.current.version,
            field_patch: scheduleFieldPatch(selected.markdown, content_markdown, supplement),
          }, current.accountId)
        } catch (error) {
          // A lost receipt, transport failure or 5xx is not proof of a failed write.
          // Do not retry with a new command ID; retain the input until an explicit reload/check.
          if (!(error instanceof JazzCanvasApiError) || error.status >= 500) {
            uncertainSupplement.current = { id, version }
            throw new Error(t("Save not confirmed. Copy your changes and reload the board to check the saved event before trying again."))
          }
          throw error
        }
      } else {
        await patchJazzCanvasMarkdown(current.boardId, id, version, crypto.randomUUID(), { content_markdown }, current.accountId)
      }
    } catch (error) {
      if (error instanceof JazzCanvasApiError && error.status === 409)
        throw new Error(t("The event changed in another window. Your input is still in the form."))
      throw error
    }
  }
  return <div data-community-board-authoring className="space-y-4 px-4 pb-4">
    {!editing && !eventSource && <div className="flex flex-wrap items-start gap-3">
      <button className="rounded border px-2 py-1 text-sm" type="button" disabled={awaitingProjection || (latest.conflict && !firstSave)} aria-busy={awaitingProjection}
        onClick={() => setEditing(latest)}>{t("Configure page")}</button>
      {awaitingProjection && <p role="status" className="text-sm text-muted-foreground">{t("Loading…")}</p>}
      {!latest.conflict && <CommunityPreviewControl store={store} snapshot={snapshot} onFocusPreview={onPreviewFocus} />}
      <QueueRankSection store={store} snapshot={snapshot} canConfigure />
      {eventEditor && <button className="rounded border px-2 py-1 text-sm" type="button"
        disabled={!eventEditor.choices.length} onClick={() => setEventSource({ base: latest, editor: eventEditor })}>
        {t("Edit event")}</button>}
      {eventEditor && !eventEditor.choices.length && <p role="status" className="text-sm text-muted-foreground">
        {t("No events are available to edit.")}</p>}
      {latest.conflict && <p role="status">{t("This layer has two page configurations. Keep only one configuration note on the board.")}</p>}
    </div>}
    {editing && <CommunityViewBuilder initialDraft={readRetainedDraft()}
      initialConfig={firstSave ? JSON.parse(firstSave.markdown) : editing.value}
      choices={choices} onSave={saveConfig} onDraftChange={retainDraft}
      onClose={() => setEditing(null)}
      saveBlocked={awaitingProjection || (!!firstSave && firstSave.state !== "retry-ready")}
      onCheckSave={firstSave && firstSave.state !== "pending" ? checkFirstSave : undefined} />}
    {eventSource && <CommunityEventEditor allowSupplement={scheduleSupplementEnabled && snapshot.rootId === null}
      template={eventSource.editor.template} timeZone={eventSource.editor.timeZone}
      choices={eventEditor && sameConfiguration(eventSource.base, latest) ? eventEditor.choices : eventSource.editor.choices}
      onSave={saveEvent} onClose={() => setEventSource(null)} />}
  </div>
}
