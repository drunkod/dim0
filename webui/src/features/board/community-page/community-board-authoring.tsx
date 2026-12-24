import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { useCanvasStore } from "@canvas-harness/react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { useCopy } from "@/i18n"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { JazzCanvasApiError, loadJazzCanvas, patchJazzCanvasMarkdown, patchJazzScheduleSupplement, writeJazzNote, type JazzCanvasPatchReceipt } from "../jazz/jazz-canvas-api"
import { readConfirmedBoardProjection, useConfirmedBoardProjection, type ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { markdown } from "../view-data/fields"
import { configurationId, configurationTitle, readAuthoring, readEventEditor, sameConfiguration, validatedBody, type AuthoringState } from "./authoring"
import { CommunityEventEditor } from "./event-editor"
import { CommunityPreviewControl } from "./preview-control"
import { scheduleFieldPatch } from "./schedule-supplement"
import { scheduleSupplementEnabled } from "./schedule-supplement-flag"
import { QueueRankSection } from "./queue-rank-editor"
import { useQueueRankAttemptOwner, type QueueRankAttemptOwner } from "./queue-rank-save"
import { CommunityViewBuilder, type CommunityViewDraft } from "./view-builder"
import { PageConfigurationSummary } from "./page-configuration-summary"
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
  // A confirmed Viewer snapshot can arrive before an older editable canvas is repainted.
  if (!writable || visibility !== "private" || (role !== "owner" && role !== "member") ||
      !snapshot || snapshot.publicRead || snapshot.nativeRole === "viewer" ||
      snapshot.boardId !== boardId || snapshot.rootId !== (rootId ?? null)) return null
  return <AuthoringSheet key={JSON.stringify([snapshot.accountId, snapshot.boardId, snapshot.rootId])}
    store={store} snapshot={snapshot} firstCreateCapability={firstCreateCapability} />
}

type Props = { snapshot: ConfirmedBoardProjection; store: CanvasStore; firstCreateCapability?: BoardFirstCreateCapabilityState }

type ExistingConfigRequest = Readonly<{
  accountId: string; boardId: string; rootId: string | null
  id: string; previousVersion: number; requestId: string; originalMarkdown: string; body: string
}>
type ExistingConfigSave = Readonly<ExistingConfigRequest & (
  { kind: "pending" } | { kind: "unknown" } | { kind: "blocked" } | { kind: "acknowledged"; version: number }
)>
type PendingConfigSave = Extract<ExistingConfigSave, { kind: "pending" }>

type EventChoice = NonNullable<ReturnType<typeof readEventEditor>>["choices"][number]
type EventRequest = ExistingConfigRequest & Readonly<{
  configurationId: string; configurationVersion: number; choice: EventChoice
  template: "schedule" | "chronicle"; timeZone: string
}>
type EventSave = Readonly<EventRequest & (
  { kind: "pending" | "unknown" | "blocked" | "rejected" | "settled-rejected" } |
  { kind: "acknowledged" | "settled-acknowledged"; version: number }
)>
function eventChoice(operation: EventRequest, snapshot: ConfirmedBoardProjection, current: AuthoringState) {
  if (operation.accountId !== snapshot.accountId || operation.boardId !== snapshot.boardId ||
      operation.rootId !== snapshot.rootId || current.conflict || current.current?.id !== operation.configurationId ||
      current.current.version !== operation.configurationVersion) return undefined
  return readEventEditor(snapshot, current)?.choices.find(item => item.id === operation.id)
}
function canRetryEvent(operation: EventSave | null, snapshot: ConfirmedBoardProjection, current: AuthoringState) {
  if (operation?.kind !== "unknown") return false
  const choice = eventChoice(operation, snapshot, current)
  // New writes still need exact eligible original base; at a later revision only
  // the existing historical receipt may succeed under the ordinary server's CAS.
  return !!choice && (choice.version > operation.previousVersion ||
    (choice.version === operation.previousVersion && choice.markdown === operation.originalMarkdown))
}
function eventSaveHeld(operation: EventSave | null, snapshot: ConfirmedBoardProjection, current: AuthoringState): boolean {
  if (!operation || operation.kind === "settled-acknowledged" || operation.kind === "settled-rejected") return false
  if (operation.kind !== "acknowledged" && operation.kind !== "rejected") return true
  const choice = eventChoice(operation, snapshot, current)
  if (!choice) return true
  if (operation.kind === "acknowledged") {
    // The committed receipt is not a delivery receipt. Wait for a separately
    // confirmed projection; a later version is a new revision, not our payload.
    return !(choice.version > operation.version || (choice.version === operation.version && choice.markdown === operation.body))
  }
  return choice.version <= operation.previousVersion
}


function canRetryOriginal(operation: ExistingConfigSave | null, snapshot: ConfirmedBoardProjection, current: AuthoringState) {
  if (operation?.kind !== "unknown" || operation.accountId !== snapshot.accountId ||
      operation.boardId !== snapshot.boardId || operation.rootId !== snapshot.rootId ||
      current.conflict || current.current?.id !== operation.id) return false
  // At a later version, only a historical receipt can succeed under ordinary CAS.
  if (current.current.version > operation.previousVersion) return true
  if (current.current.version !== operation.previousVersion ||
      markdown(current.current.payload.content) !== operation.originalMarkdown) return false
  // At the original version a retry may perform the write. Revalidate its exact
  // saved declaration against the current allowed notes/frame before offering it.
  try { return validatedBody(JSON.parse(operation.body), current) === operation.body }
  catch { return false }
}

// Ordinary /canvas/patch uses these exact namespaced IDs in canvas-versioned-patch.ts
// and verifies the fingerprint on receipt replay before checking the old version.
async function patchReceiptUuid(...parts: string[]) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("\0")))).slice(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x50
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const h = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-")
}
async function matchesPatchReceipt(receipt: JazzCanvasPatchReceipt, operation: ExistingConfigRequest) {
  const receiptId = await patchReceiptUuid("dim0:canvas-patch:receipt:v1", operation.boardId, operation.accountId, operation.requestId)
  const eventId = await patchReceiptUuid("dim0:canvas-patch:event:v1", receiptId)
  return !!receipt && receipt.receiptId === receiptId && receipt.eventId === eventId &&
    typeof receipt.replayed === "boolean" && receipt.kind === "node" && receipt.id === operation.id &&
    receipt.boardId === operation.boardId && receipt.updatedBy === operation.accountId &&
    receipt.previousVersion === operation.previousVersion && Number.isSafeInteger(receipt.version) &&
    receipt.version === operation.previousVersion + 1 && receipt.payload?.id === operation.id &&
    receipt.payload.graphUid === operation.boardId && receipt.payload.version === receipt.version &&
    (receipt.payload.parentId ?? null) === operation.rootId && !Object.hasOwn(receipt.payload, "sheetParentId") &&
    markdown(receipt.payload.content) === operation.body
}
const unresolvedConfigSave = (operation: ExistingConfigSave | null) =>
  operation?.kind === "unknown" || operation?.kind === "blocked"
const versionConflict = (error: unknown) =>
  error instanceof JazzCanvasApiError && error.status === 409 && error.code === "Canvas version conflict"

function awaitingConfigProjection(authoring: AuthoringState, operation: ExistingConfigSave | null): boolean {
  return operation?.kind === "acknowledged" && authoring.current?.id === operation.id &&
    authoring.current.version < operation.version
}

function confirmedEditingBase(editing: AuthoringState, current: AuthoringState, operation: ExistingConfigSave | null) {
  // A reopened form may keep its newer draft, but only the exact confirmation
  // of our prior save may advance its old edit base without an explicit reopen.
  return operation?.kind === "acknowledged" &&
    editing.current?.id === operation.id && editing.current.version === operation.previousVersion &&
    current.current?.id === operation.id && current.current.version === operation.version &&
    markdown(current.current.payload.content) === operation.body ? current : editing
}

// The original configuration identity/version travels with the local input,
// rather than silently adopting whichever revision is current at reopen.
type RetainedConfigDraft = Readonly<{ base: AuthoringState; draft: CommunityViewDraft }>

function AuthoringSheet({ store, snapshot, firstCreateCapability }: Props) {
  const { t } = useCopy()
  const [open, setOpen] = useState(false)
  // The sheet may close while a response is outstanding. Keep its exact
  // first-create evidence on the account/Board/layer-keyed owner, not the form.
  const firstSaveRef = useRef<FirstPageSave | null>(null)
  // Existing-config writes share this keyed owner across close/reopen, not the form's busy flag.
  const existingConfigSaveRef = useRef<ExistingConfigSave | null>(null)
  const [existingConfigSave, setExistingConfigSave] = useState<ExistingConfigSave | null>(null)
  const readExistingConfigSave = useCallback(() => existingConfigSaveRef.current, [])
  const changeExistingConfigSave = useCallback((expected: ExistingConfigSave | null, next: ExistingConfigSave | null) => {
    if (existingConfigSaveRef.current !== expected) return false
    existingConfigSaveRef.current = next
    setExistingConfigSave(next)
    return true
  }, [])
  // Keep the exact ordinary event attempt when either editor or Sheet closes.
  // This is session-scoped, not a durable or cross-account receipt cache.
  const eventSaveRef = useRef<EventSave | null>(null)
  const [eventSave, setEventSave] = useState<EventSave | null>(null)
  const readEventSave = useCallback(() => eventSaveRef.current, [])
  const changeEventSave = useCallback((expected: EventSave | null, next: EventSave) => {
    if (eventSaveRef.current !== expected) return false
    eventSaveRef.current = next
    setEventSave(next)
    return true
  }, [])
  useLayoutEffect(() => {
    // Record a terminal reconciliation on the keyed owner, even while the Sheet
    // is closed. Later edits, replacement or removal of the formerly eligible
    // event/configuration must not turn a settled attempt back into a write hold.
    // Unknown/blocked outcomes can never settle by observing a row alone.
    if (!eventSave || (eventSave.kind !== "acknowledged" && eventSave.kind !== "rejected") ||
        eventSaveHeld(eventSave, snapshot, readAuthoring(snapshot))) return
    changeEventSave(eventSave, eventSave.kind === "acknowledged"
      ? { ...eventSave, kind: "settled-acknowledged" }
      : { ...eventSave, kind: "settled-rejected" })
  }, [eventSave, snapshot, changeEventSave])
  const [firstSave, setFirstSaveValue] = useState<FirstPageSave | null>(null)
  const draftRef = useRef<RetainedConfigDraft | null>(null)
  const draftGeneration = useRef(0)
  const retainDraft = useCallback((draft: RetainedConfigDraft | null) => { draftRef.current = draft; draftGeneration.current++ }, [])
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
  const rankSaveOwner = useQueueRankAttemptOwner()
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
        existingConfigSave={existingConfigSave} readExistingConfigSave={readExistingConfigSave}
        eventSave={eventSave} readEventSave={readEventSave} changeEventSave={changeEventSave}
        rankSaveOwner={rankSaveOwner}
        changeExistingConfigSave={changeExistingConfigSave} />}
    </SheetContent>
  </Sheet>
}

function BoardControls({ snapshot, store, firstCreateCapability, onPreviewFocus, firstSave, readFirstSave, setFirstSave,
  readRetainedDraft, retainDraft, captureDraftGeneration, clearDraft,
  eventSave, readEventSave, changeEventSave,
  rankSaveOwner, existingConfigSave, readExistingConfigSave, changeExistingConfigSave }: Props & {
  rankSaveOwner: QueueRankAttemptOwner
  eventSave: EventSave | null
  readEventSave: () => EventSave | null
  changeEventSave: (expected: EventSave | null, next: EventSave) => boolean
  existingConfigSave: ExistingConfigSave | null
  readExistingConfigSave: () => ExistingConfigSave | null
  changeExistingConfigSave: (expected: ExistingConfigSave | null, next: ExistingConfigSave | null) => boolean
  onPreviewFocus: () => void
  firstSave: FirstPageSave | null
  readFirstSave: () => FirstPageSave | null
  setFirstSave: (value: FirstPageSave | null) => void
  readRetainedDraft: () => RetainedConfigDraft | null
  retainDraft: (value: RetainedConfigDraft | null) => void
  captureDraftGeneration: () => number
  clearDraft: (generation: number) => void
}) {
  const { t } = useCopy()
  const [editing, setEditing] = useState<AuthoringState | null>(null)
  const [eventSource, setEventSource] = useState<{ base: AuthoringState; editor: NonNullable<ReturnType<typeof readEventEditor>> } | null>(null)
  const uncertainSupplement = useRef<{ id: string; version: number } | null>(null)
  const latest = useMemo(() => readAuthoring(snapshot), [snapshot])
  const existingSavePending = existingConfigSave?.kind === "pending"
  const existingSaveUnresolved = unresolvedConfigSave(existingConfigSave)
  const canRetry = canRetryOriginal(existingConfigSave, snapshot, latest)
  const awaitingProjection = awaitingConfigProjection(latest, existingConfigSave)
  const staleDraft = !!editing && !firstSave && !existingSavePending && !awaitingProjection &&
    !sameConfiguration(confirmedEditingBase(editing, latest, existingConfigSave), latest)
  const onDraftChange = useCallback((draft: CommunityViewDraft, modified: boolean) => {
    if (editing) retainDraft(modified ? { base: editing, draft } : null)
  }, [editing, retainDraft])
  const eventEditor = useMemo(() => readEventEditor(snapshot, latest), [snapshot, latest])
  const eventHeld = eventSaveHeld(eventSave, snapshot, latest)
  const eventRetry = canRetryEvent(eventSave, snapshot, latest)
  const eventNotice = eventSave?.kind === "pending" ? t("Saving…")
    : eventSave?.kind === "rejected" && eventHeld ? t("The event changed in another window. Your input is still in the form.")
    : eventSave?.kind === "acknowledged" ? t(eventHeld
      ? eventChoice(eventSave, snapshot, latest) ? "Waiting for the saved event on the Board." : "The original event save was confirmed. Reload the board before editing again."
      : "The original event save was confirmed.")
    : eventSave?.kind === "settled-acknowledged" ? t("The original event save was confirmed.")
    : eventHeld ? t(eventRetry ? "The original event save is unconfirmed. Retrying sends only the originally submitted changes." : "Save not confirmed. Copy your changes and reload the board to check the saved event before trying again.")
    : undefined
  const choices = useMemo(() => Array.from(latest.data.rows(), row => ({
    id: row.id, kind: row.type, title: row.fields(["title"])[0]?.value || "", bounds: row.bounds,
  })), [latest])
  const currentAuthoringScope = () => {
    const current = readConfirmedBoardProjection(store)
    const state = useBoardAppStore.getState()
      if (!current || current.publicRead || current.nativeRole === "viewer" || current.boardId !== snapshot.boardId ||
          current.accountId !== snapshot.accountId || current.rootId !== snapshot.rootId ||
          state.boardId !== snapshot.boardId || (state.rootId ?? null) !== snapshot.rootId ||
          state.viewMode !== "board" || !state.canEdit || state.boardVisibility !== "private" || (state.boardRole !== "owner" && state.boardRole !== "member"))
        throw new Error(t("Configuration access or the active board changed."))
    return current
  }
  const discardStaleDraft = () => {
    const operation = readExistingConfigSave()
    if (!editing || readFirstSave() || operation?.kind === "pending" || unresolvedConfigSave(operation)) return
    try {
      const current = readAuthoring(currentAuthoringScope())
      if (awaitingConfigProjection(current, operation) ||
          sameConfiguration(confirmedEditingBase(editing, current, operation), current)) return
      clearDraft(captureDraftGeneration())
      setEditing(null)
    } catch { /* The active context changed; never discard from a stale control. */ }
  }
  const dispatchExisting = async (pending: PendingConfigSave, previous: ExistingConfigSave | null, retry: boolean) => {
    try {
      const receipt = await patchJazzCanvasMarkdown(pending.boardId, pending.id, pending.previousVersion, pending.requestId,
        { content_markdown: pending.body }, pending.accountId)
      if (!await matchesPatchReceipt(receipt, pending))
        throw new Error(t("Could not verify the saved page. Your input is still in the form."))
      if (!changeExistingConfigSave(pending, { ...pending, kind: "acknowledged", version: receipt.version }))
        throw new Error(t("Configuration access or the active board changed."))
    } catch (reason) {
      // Only a documented version conflict on a first attempt proves that this
      // request did not commit. An already-uncertain request is not cleared by conflict.
      if (versionConflict(reason)) {
        changeExistingConfigSave(pending, retry ? { ...pending, kind: "blocked" } : previous)
        if (!retry) throw reason
      } else {
        changeExistingConfigSave(pending, { ...pending, kind: "unknown" })
      }
      throw new Error(t("Could not verify the saved page. Your input is still in the form."))
    }
  }
  const retryOriginalSave = async () => {
    const operation = readExistingConfigSave()
    const current = currentAuthoringScope()
    if (!operation || operation.kind !== "unknown" || !canRetryOriginal(operation, current, readAuthoring(current)))
      throw new Error(t("Configuration access or the active board changed."))
    const pending: PendingConfigSave = { ...operation, kind: "pending" }
    if (!changeExistingConfigSave(operation, pending)) throw new Error(t("Saving…"))
    // Never use the current form fields, version or a new ID here.
    await dispatchExisting(pending, operation, true)
    return t("The original save was confirmed. Your latest input is still in the form.")
  }
  const saveConfig = async (config: unknown) => {
    if (!editing) return
    const generation = captureDraftGeneration()
    const prior = readFirstSave()
    if (prior && (prior.state !== "retry-ready" || editing.current))
      throw new Error(t("Save not confirmed. Check the saved page before trying again."))
    const stillCurrent = () => {
      const authoring = readAuthoring(currentAuthoringScope())
      const operation = readExistingConfigSave()
      if (operation?.kind === "pending") throw new Error(t("Saving…"))
      if (unresolvedConfigSave(operation)) throw new Error(t("Could not verify the saved page. Your input is still in the form."))
      if (awaitingConfigProjection(authoring, operation)) throw new Error(t("Loading…"))
      const base = confirmedEditingBase(editing, authoring, operation)
      if (!sameConfiguration(base, authoring)) throw new Error(t("The configuration changed on the board. Your draft is still here."))
      const body = validatedBody(config, authoring)
      if (!body) throw new Error(t("Check the selected notes, fields and frame."))
      return { body, current: base.current, operation }
    }
    const { boardId, rootId, accountId } = snapshot
    try {
      if (editing.current) {
        const { body, current, operation } = stillCurrent()
        if (!current) throw new Error(t("Configuration access or the active board changed."))
        const pending: PendingConfigSave = {
          kind: "pending", boardId, accountId, rootId, id: current.id, previousVersion: current.version,
          requestId: crypto.randomUUID(), originalMarkdown: markdown(current.payload.content), body,
        }
        if (!changeExistingConfigSave(operation, pending)) throw new Error(t("Saving…"))
        await dispatchExisting(pending, operation, false)
      } else {
        const id = await configurationId(boardId, rootId)
        const { body } = stillCurrent()
        try {
          await saveFirstPageWithReceipt({
            scope: { accountId, boardId, rootId }, id, markdown: body, prior,
            read: readFirstSave, retain: setFirstSave, capability: firstCreateCapability,
            requestId: () => crypto.randomUUID(),
            beforeDispatch: () => stillCurrent().body,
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
  const currentEventScope = () => {
    const current = readConfirmedBoardProjection(store)
    const state = useBoardAppStore.getState()
    if (!current || current.publicRead || current.nativeRole === "viewer" || current.boardId !== snapshot.boardId ||
        current.accountId !== snapshot.accountId || current.rootId !== snapshot.rootId ||
        state.boardId !== snapshot.boardId || (state.rootId ?? null) !== snapshot.rootId ||
        state.viewMode !== "board" || !state.canEdit || state.boardVisibility !== "private" || (state.boardRole !== "owner" && state.boardRole !== "member"))
      throw new Error(t("Event editing access or the active board changed."))
    return current
  }
  const dispatchEvent = async (attempt: EventSave, retry: boolean) => {
    try {
      const receipt = await patchJazzCanvasMarkdown(attempt.boardId, attempt.id, attempt.previousVersion,
        attempt.requestId, { content_markdown: attempt.body }, attempt.accountId)
      if (!await matchesPatchReceipt(receipt, attempt)) throw new Error("Unverified event receipt")
      if (!changeEventSave(attempt, { ...attempt, kind: "acknowledged", version: receipt.version }))
        throw new Error("Event attempt changed")
    } catch (reason) {
      if (!retry && versionConflict(reason)) {
        changeEventSave(attempt, { ...attempt, kind: "rejected" })
        throw reason
      }
      changeEventSave(attempt, { ...attempt, kind: retry && reason instanceof JazzCanvasApiError && reason.status === 409 ? "blocked" : "unknown" })
      throw new Error(t("Save not confirmed. Copy your changes and reload the board to check the saved event before trying again."))
    }
  }
  const retryOriginalEventSave = async () => {
    const operation = readEventSave()
    const current = currentEventScope()
    if (!operation || operation.kind !== "unknown" || !canRetryEvent(operation, current, readAuthoring(current)))
      throw new Error(t("Event editing access or the active board changed."))
    const attempt: EventSave = { ...operation, kind: "pending" }
    if (!changeEventSave(operation, attempt)) return
    await dispatchEvent(attempt, true)
  }
  const saveEvent = async (id: string, version: number, content_markdown: string, supplement?: string | null) => {
    const current = currentEventScope()
    const authoring = readAuthoring(current)
    if (!eventSource || !sameConfiguration(eventSource.base, authoring))
      throw new Error(t("The frame or view settings changed. Close the form and open it again."))
    const selected = readEventEditor(current, authoring)?.choices.find(item => item.id === id)
    if (!selected || selected.version !== version) throw new Error(t("Someone changed the event on the board. Your input is still in the form."))
    const previousEvent = readEventSave()
    if (eventSaveHeld(previousEvent, current, authoring))
      throw new Error(t("Save not confirmed. Copy your changes and reload the board to check the saved event before trying again."))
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
        if (!authoring.current) throw new Error(t("Event editing access or the active board changed."))
        const attempt: EventSave = {
          kind: "pending", boardId: current.boardId, accountId: current.accountId, rootId: current.rootId,
          configurationId: authoring.current.id, configurationVersion: authoring.current.version,
          choice: { ...selected }, template: eventSource.editor.template, timeZone: eventSource.editor.timeZone,
          id, previousVersion: version, requestId: crypto.randomUUID(),
          originalMarkdown: selected.markdown, body: content_markdown,
        }
        if (!changeEventSave(previousEvent, attempt)) throw new Error(t("Saving…"))
        await dispatchEvent(attempt, false)
      }
    } catch (error) {
      if (error instanceof JazzCanvasApiError && error.status === 409)
        throw new Error(t("The event changed in another window. Your input is still in the form."))
      throw error
    }
  }
  return <div data-community-board-authoring className="min-w-0 space-y-4 px-4 pb-4">
    {(existingSavePending || awaitingProjection) && <p role="status" className="text-sm text-muted-foreground">
      {t(existingSavePending ? "Saving…" : "Loading…")}</p>}
    {!eventSource && eventNotice && <p role="status">{eventNotice}</p>}
    {!editing && !eventSource && <PageConfigurationSummary authoring={latest} />}
    {!editing && !eventSource && <div className="flex min-w-0 flex-wrap items-start gap-3">
      <button className="rounded border px-2 py-1 text-sm" type="button"
        disabled={awaitingProjection || (latest.conflict && !firstSave && !readRetainedDraft())}
        onClick={() => {
          const operation = readExistingConfigSave()
          if (awaitingConfigProjection(latest, operation)) return
          const retained = readRetainedDraft()
          setEditing(retained ? confirmedEditingBase(retained.base, latest, operation) : latest)
        }}>{t("Configure page")}</button>
      {!latest.conflict && <CommunityPreviewControl store={store} snapshot={snapshot} onFocusPreview={onPreviewFocus} />}
      <QueueRankSection store={store} snapshot={snapshot} canConfigure owner={rankSaveOwner} />
      {(eventEditor || (eventHeld && eventSave)) && <button className="rounded border px-2 py-1 text-sm" type="button"
        disabled={!eventEditor?.choices.length && !eventHeld} onClick={() => {
          if (eventHeld && eventSave) setEventSource({ base: latest, editor: { template: eventSave.template, timeZone: eventSave.timeZone, choices: [eventSave.choice] } })
          else if (eventEditor) setEventSource({ base: latest, editor: eventEditor })
        }}>
        {t("Edit event")}</button>}
      {eventEditor && !eventEditor.choices.length && <p role="status" className="text-sm text-muted-foreground">
        {t("No events are available to edit.")}</p>}
      {latest.conflict && <p role="status">{t("This layer has two page configurations. Keep only one configuration note on the board.")}</p>}
    </div>}
    {editing && (staleDraft || existingSaveUnresolved) && <div className="space-y-2 rounded border p-3 text-sm">
      {staleDraft && <p role="status">{t("The configuration changed on the board. Your draft is still here.")}</p>}
      {existingSaveUnresolved
        ? <p role="status">{t(canRetry
          ? "The original save is unconfirmed. Retrying sends only the original input and may complete that save."
          : "A save could not be verified. Copy your input and reload the board to check the saved page.")}</p>
        : <>
          <p>{t("Copy your input before discarding the draft and opening the saved configuration.")}</p>
          <button type="button" className="rounded border px-2 py-1" onClick={discardStaleDraft}>{t("Discard stale draft")}</button>
        </>}
    </div>}
    {editing && <CommunityViewBuilder initialDraft={readRetainedDraft()?.draft}
      initialConfig={firstSave ? JSON.parse(firstSave.markdown) : editing.value}
      choices={choices} onSave={saveConfig} onDraftChange={onDraftChange}
      onClose={() => setEditing(null)}
      saveBlocked={existingSavePending || existingSaveUnresolved || awaitingProjection || staleDraft || (!!firstSave && firstSave.state !== "retry-ready")}
      onRetryOriginalSave={canRetry ? retryOriginalSave : undefined}
      onCheckSave={firstSave && firstSave.state !== "pending" ? checkFirstSave : undefined} />}
    {eventSource && <CommunityEventEditor allowSupplement={scheduleSupplementEnabled && snapshot.rootId === null}
      retainedAttempt={eventHeld && eventSave ? { choice: eventSave.choice, markdown: eventSave.body,
        template: eventSave.template, timeZone: eventSave.timeZone } : undefined}
      saveBlocked={eventHeld} holdMessage={eventNotice} onRetryOriginalSave={eventRetry ? retryOriginalEventSave : undefined}
      template={eventSource.editor.template} timeZone={eventSource.editor.timeZone}
      contextStale={!eventEditor || !sameConfiguration(eventSource.base, latest)}
      choices={eventEditor && sameConfiguration(eventSource.base, latest) ? eventEditor.choices : eventSource.editor.choices}
      onSave={saveEvent} onClose={() => setEventSource(null)} />}
  </div>
}
