import { useEffect, useLayoutEffect, useRef } from "react"
import { bindConfirmedBoardProjection } from "../view-data/confirmed-board"
import { getLocalStores } from "@/features/local-stores"
import { jazzBreadcrumbItems, type JazzBreadcrumbItem } from "./jazz-breadcrumb-model"
import {outsideJazzQuotaCounts,type JazzQuotaCounts} from "@/features/board/lib/jazz-quota-count"
import type { CanvasStore, Op } from "@canvas-harness/core"
import type { BoardRole } from "@/features/board/api/get-board"
import type { Graph } from "@/features/board/types/board"
import { nodeToNote } from "../harness/convert/node-to-note"
import { edgeToLink } from "../harness/convert/edge-to-link"
import { setGenerationActive } from "../harness/canvas/generation-barrier"
import { applyGraphToStore } from "../harness/persist/snapshot-load"
import { currentJazzIdentity } from "./jazz-auth-client"
import { offlineIdentityEvent, offlineIdentityKey, readOfflineIdentity } from "./jazz-offline-identity"
import { JazzNoteOutbox,strictTextDraft,isReviewedDraft } from "./jazz-note-outbox"
import { isSheetBodyDraft } from "./jazz-note-outbox"
import { submitJazzNoteOutboxEntry } from "./jazz-note-outbox-replay"
import { installJazzSheetDeleteHandler } from "./jazz-sheet-subtree"
import { deleteJazzSheetSubtree, type SheetSubtreeCommand } from "./jazz-canvas-api"
import { useToolConfirm } from "@/features/agent/engine/tool-confirm-store"
import type { JazzNoteOutboxScope } from "./jazz-note-outbox"
import type { JazzNoteOutboxRecord } from "@/features/board/persist/local/idb"
import {
  JazzCanvasApiError,
  JazzCanvasReadNetworkError,
  createJazzCanvasEntity,
  deleteJazzCanvasEntity,
  loadJazzCanvas,
  splitJazzCanvasEntities,
  subscribeJazzCanvas,
  updateJazzCanvasEntity,
  type JazzCanvasRecord,
  type JazzCanvasSnapshot,
} from "./jazz-canvas-api"


const markdownNoteTypes = new Set([
  "rectangle", "text", "sheet", "ellipse", "diamond", "soft-diamond", "tag",
  "layered-circle", "layered-rectangle", "thought-cloud", "capsule", "layered-diamond", "slide",
])


const bodyPatchFrom = (
  current: JazzCanvasRecord | undefined,
  op: Extract<Op, { type: "node.update" }>,
): { content_markdown: string } | null => {
  const style = current?.kind === "node" && current.payload.type === "note"
    ? current.payload.style : undefined
  if (!current || current.kind !== "node" || current.payload.type !== "note" ||
      !style || typeof style !== "object" || Array.isArray(style) ||
      !markdownNoteTypes.has(String((style as Record<string, unknown>).type)) ||
      Object.keys(op.patch).length !== 1 || !Object.hasOwn(op.patch, "content") ||
      typeof op.patch.content !== "string") return null
  return { content_markdown: op.patch.content }
}


type SyncCallbacks = {
  /** Optional committed UI scope fence, captured by the originating effect. */
  isCurrentScope?: () => boolean
  onRole: (role: BoardRole) => void
  onReady: () => void
  onMetadata?: (metadata:{visibility:"private"|"public";title?:string;publicRead:boolean})=>void
  onContents?: (items: JazzBreadcrumbItem[]) => void
  onQuotaOutside?: (counts: JazzQuotaCounts | null) => void
  onConnection?: (status: "connecting" | "live" | "reconnecting") => void
  onError: (message: string) => void
  onAccessRemoved: (status: 401 | 403) => void
}


/** Bind the Dim0 canvas to Jazz and journal ordinary Markdown body edits offline. */
export function useJazzCanvasSync(
  store: CanvasStore,
  boardId: string | null,
  enabled: boolean,
  rootId: string | null,
  callbacks: SyncCallbacks,
): void {
  const callbacksRef = useRef(callbacks)
  callbacksRef.current = callbacks
  const projection = useRef<ReturnType<typeof bindConfirmedBoardProjection> | null>(null)
  useLayoutEffect(() => {
    if (import.meta.env.VITE_DIM0_COMMUNITY_PAGE !== "1" || !enabled || !boardId) return
    const scope = callbacksRef.current
    const lease = bindConfirmedBoardProjection(store, { boardId, rootId }, () => scope.isCurrentScope?.() ?? true)
    projection.current = lease
    const clearIfAccountChanged = () => {
      const accountId = lease.boundAccountId()
      if (accountId && readOfflineIdentity()?.accountId !== accountId) lease.close()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === offlineIdentityKey) clearIfAccountChanged()
    }
    window.addEventListener(offlineIdentityEvent, clearIfAccountChanged)
    window.addEventListener("storage", onStorage)
    return () => {
      window.removeEventListener(offlineIdentityEvent, clearIfAccountChanged)
      window.removeEventListener("storage", onStorage)
      lease.close()
      if (projection.current === lease) projection.current = null
    }
  }, [store, boardId, enabled, rootId])

  useEffect(() => {
    if (!enabled || !boardId) return
    // A previous effect must not notify a newly rendered scope via the mutable
    // callbacks ref. Pin lifecycle callbacks and the scope check together.
    const lease = projection.current
    const scopeCallbacks = callbacksRef.current
    const currentScope = () => scopeCallbacks.isCurrentScope?.() ?? true
    const notifyRole = (role: BoardRole) => {
      if (currentScope()) scopeCallbacks.onRole(role)
    }

    let disposed = false
    let hydrated = false
    let blocked = false
    let accessClosed = false
    let busy = false
    let replayDeferred = false
    let exclusiveDraftFence = false
    let snapshotRole: BoardRole = null
    let publicRead=false
    let debounce: ReturnType<typeof setTimeout> | null = null
    let appliedSignature: string | null = null
    let readSequence = 0
    let acceptedRead = 0
    let projectionDeniedThrough = 0
    let writeEpoch = 0
    let acceptedGenerationRevision = -1
    const inFlight = new Set<number>()
    let lastReadError = ""
    const dirty = new Set<string>()
    const versions = new Map<string, JazzCanvasRecord>()
    type OutboxContext = { outbox: JazzNoteOutbox; scope: JazzNoteOutboxScope }
    let outboxReady: Promise<OutboxContext> | null = null
    const getOutbox = (): Promise<OutboxContext> => {
      if (!outboxReady) {
        outboxReady = Promise.all([currentJazzIdentity(), getLocalStores()])
          .then(([identity, stores]) => {
            if (!identity) throw new Error("Sign in is required to journal Jazz board edits")
            const scope: JazzNoteOutboxScope = { accountId: identity.accountId, subjectId: identity.id, boardId }
            return { outbox: new JazzNoteOutbox(stores.engine), scope }
          })
          .catch((error: unknown) => {
            outboxReady = null
            throw error
          })
      }
      return outboxReady
    }
    let journalQueue: Promise<void> = Promise.resolve()

    const pendingJournal = async (): Promise<JazzNoteOutboxRecord[]> => {
      await journalQueue
      const { outbox, scope } = await getOutbox()
      return outbox.list(scope)
    }

    const journalBodyEdit = (id: string, patch: { content_markdown: string }, baseVersion: number): Promise<void> => {
      const requestId = crypto.randomUUID()
      const exactPatch = structuredClone(patch)
      const operation = journalQueue.then(async () => {
        const { outbox, scope } = await getOutbox()
        await outbox.enqueue({
          ...scope, entityId: id, baseVersion, requestId, patch: exactPatch,
        })
      })
      journalQueue = operation.catch(() => {})
      return operation
    }

    const conflictMessage = "Editing suspended. Another editor changed this note first. Your Markdown draft is saved on this device. Copy local draft before refreshing. No changes were automatically overwritten."
    const suspendForConflict = (position = false, title = false): void => {
      if (disposed || accessClosed || blocked) return
      blocked = true
      notifyRole("viewer")
      callbacksRef.current.onError(title ? "Title draft needs attention. Recover it in the downloaded board. No changes were automatically overwritten." : position ? "Geometry draft needs attention. Recover it in the downloaded board. No changes were automatically overwritten." : conflictMessage)
    }

    notifyRole(null)
    if(currentScope())scopeCallbacks.onQuotaOutside?.(null)
    setGenerationActive(store, false)
    callbacksRef.current.onContents?.([])
    callbacksRef.current.onConnection?.("connecting")

    // Loss of CANONICAL READ access is final. Clear old private data before
    // navigating away; a rejected write alone may simply be a viewer action.
    const closeRevokedBoard = (error: unknown): boolean => {
      if (!(error instanceof JazzCanvasApiError) ||
          (error.status !== 401 && error.status !== 403)) return false
      if (disposed || accessClosed || !currentScope()) return true
      accessClosed = true
      lease?.clear()
      blocked = true
      if (debounce) clearTimeout(debounce)
      dirty.clear()
      versions.clear()
      const empty: Graph = {
        uid: boardId, type: "graph", nodes: [], edges: [],
        readonly: true, visibility: "private", createdAt: new Date(0).toISOString(),
      }
      applyGraphToStore(store, empty, { mode: "replace" })
      notifyRole(null)
      if(currentScope())scopeCallbacks.onQuotaOutside?.(null)
      callbacksRef.current.onContents?.([])
      callbacksRef.current.onConnection?.("reconnecting")
      if (currentScope()) scopeCallbacks.onAccessRemoved(error.status)
      return true
    }

    /** Paint the editor only; its local recovery journal must never feed a participant view. */
    const applySnapshot = async (snapshot: JazzCanvasSnapshot, stale: () => boolean): Promise<boolean> => {
      if (stale() || busy || dirty.size > 0 || blocked) return false
      const drafts = snapshot.public_read===true?[]:await pendingJournal()
      if (stale() || busy || dirty.size > 0 || blocked) return false
      const generating = snapshot.generation?.active === true
      if (generating) setGenerationActive(store, true)
      const hasConflict = drafts.some((row) => row.state === "conflict")
      exclusiveDraftFence = drafts.some(row => "position" in row.patch || "size" in row.patch || strictTextDraft(row))
      snapshotRole = snapshot.role ?? "viewer"
      publicRead=snapshot.public_read===true
      const visibility=snapshot.visibility==="public"?"public":"private"
      if(currentScope())scopeCallbacks.onMetadata?.({visibility,publicRead,...(typeof snapshot.title==="string"?{title:snapshot.title}:{})})
      const signature = snapshot.role + ":"+visibility+":"+publicRead+":" + JSON.stringify(drafts.map(row=>[row.id,row.state])) + ":" + snapshot.entities
        .map(({ id, version }) => `${id}:${version}`).sort().join("|")
      if (hydrated && signature === appliedSignature && !hasConflict) {
        if (!generating) setGenerationActive(store, false)
        return true
      }
      const { notes, links } = splitJazzCanvasEntities(snapshot)
      callbacksRef.current.onContents?.(jazzBreadcrumbItems(snapshot.entities))
      const inLayer = (item: Record<string, unknown>) =>
        !Object.hasOwn(item, "sheetParentId") && (item.parentId ?? null) === rootId
      const scopedNotes = notes.filter(inLayer).map((note) => structuredClone(note))
      const scopedLinks = links.filter(inLayer)
      const noteById = new Map(scopedNotes.map((note) => [String(note.id), note]))
      const overlayHeads = new Map<string, number>()
      for (const draft of drafts) {
        const note = noteById.get(draft.entityId)
        // Combined offline text drafts use the exclusive title fence. Keep
        // both live fields canonical, even when the pair is conflicted.
        if (!note || note.type !== "note" || !("content_markdown" in draft.patch) || strictTextDraft(draft)) continue
        const head = overlayHeads.get(draft.entityId)
        if (head === undefined || draft.expectedVersion < head) overlayHeads.set(draft.entityId, draft.expectedVersion)
        const content = note.content
        note.content = {
          ...(content && typeof content === "object" && !Array.isArray(content)
            ? content as Record<string, unknown> : {}),
          markdown: draft.patch.content_markdown,
        }
      }
      const graph: Graph = {
        uid: boardId,
        type: "graph",
        nodes: scopedNotes as unknown as NonNullable<Graph["nodes"]>,
        edges: scopedLinks as unknown as NonNullable<Graph["edges"]>,
        readonly: snapshot.role === "viewer" || hasConflict || exclusiveDraftFence,
        visibility,
        createdAt: new Date(0).toISOString(),
      }
      // Merge handles deletions from a nonempty snapshot, but the Dim0 merge
      // intentionally treats an EMPTY graph as a transient server failure.
      // A verified complete Jazz stream snapshot is different: empty means
      // all entities were deleted and must clear the board.
      // A complete Jazz snapshot may omit deleted entities while still
      // containing other nodes. Use replace for removals, merge for updates.
      const incoming = new Set([...scopedNotes, ...scopedLinks].map((item) => item.id))
      const removed = [...store.getAllNodes(), ...store.getAllEdges()]
        .some((item) => !incoming.has(String(item.id)))
      const mode = !hydrated || removed || incoming.size === 0 ? "replace" : "merge"
      lease?.beginPaint()
      applyGraphToStore(store, graph, { mode })
      if (!hasConflict && !exclusiveDraftFence) lease?.finishPaint(snapshot, overlayHeads)
      if(currentScope())scopeCallbacks.onQuotaOutside?.(outsideJazzQuotaCounts(snapshot.entities,rootId))
      appliedSignature = signature
      if (!generating) setGenerationActive(store, false)
      versions.clear()
      for (const record of snapshot.entities) versions.set(record.id, record)
      if (!hasConflict) notifyRole(exclusiveDraftFence ? "viewer" : snapshotRole)
      if (!hydrated) {
        hydrated = true
        if (currentScope()) scopeCallbacks.onReady()
      }
      if (hasConflict) suspendForConflict(drafts.some(row=>"position" in row.patch || "size" in row.patch), drafts.some(row=>strictTextDraft(row)))
      return true
    }

    /** Persist only the latest state of each locally changed entity. */
    const flush = async (): Promise<void> => {
      if (disposed || accessClosed || !hydrated || busy || blocked || publicRead || replayDeferred) return
      busy = true
      let attempted = false
      try {
        const queued = await pendingJournal()
        const { outbox, scope } = await getOutbox()
        if (disposed || accessClosed || blocked) return
        const hasPosition = queued.some(entry=>"position" in entry.patch || "size" in entry.patch)
        const hasTitle = queued.some(entry=>strictTextDraft(entry))
        if (queued.some((entry) => entry.state === "conflict")) {
          suspendForConflict(hasPosition,hasTitle)
          return
        }
        if (hasPosition || hasTitle) {
          exclusiveDraftFence = true
          notifyRole("viewer")
          if (dirty.size > 0) {
            blocked = true
            callbacksRef.current.onError(hasTitle ? "Title draft pending sync. Recover it in the downloaded board before editing. Copy unsaved local changes before leaving." : "Geometry draft pending sync. Recover it in the downloaded board before editing. Copy unsaved local changes before leaving.")
            return
          }
          if (snapshotRole === "viewer") {
            for (const entry of queued) if (!isSheetBodyDraft(entry)&&("position" in entry.patch || "size" in entry.patch || strictTextDraft(entry))) await outbox.markConflict(entry)
            suspendForConflict(hasPosition,hasTitle)
            return
          }
        }
        if (queued.length === 0 && dirty.size === 0) return
        // Every canvas refresh checks the journal. An empty check is not a
        // write and must not invalidate a newer in-flight canonical read.
        writeEpoch++
        if (queued.length > 0) {
          const identity = await currentJazzIdentity()
          if (!identity || identity.accountId !== scope.accountId || ((hasTitle||queued.some(isReviewedDraft)) && identity.id !== scope.subjectId)) {
            closeRevokedBoard(new JazzCanvasApiError(401, "identity"))
            return
          }
          attempted = true
        }
        for (const entry of queued) {
          if (disposed || accessClosed || blocked) return
          // Do not dispatch a stale or hidden-head entry. The first
          // strict text receipt must be durably acknowledged before the
          // next entry can become the all-subject queue head.
          if (!await outbox.isPendingHead(entry) || disposed || accessClosed || blocked || !currentScope()) return
          try {
            const submitted = await submitJazzNoteOutboxEntry(entry)
            if (submitted.kind === "position" || submitted.kind === "size") {
              await outbox.acknowledge(entry, {...submitted.receipt.entities[0],receiptId:submitted.receipt.receiptId,replayed:submitted.receipt.replayed})
              // A formatting receipt contains metadata only. Refresh canonical
              // geometry and version before allowing any generic canvas write.
              appliedSignature = null
              return
            }
            await outbox.acknowledge(entry, submitted.record)
            if (!disposed && !accessClosed) versions.set(entry.entityId, submitted.record)
            if (submitted.kind === "strict-text") {
              // Keep the live canvas canonical. A downloaded title draft
              // never enters the generic writer or overlays a remote title.
              appliedSignature = null
              return
            }
          } catch (error) {
            if (error instanceof JazzCanvasApiError && (error.status === 409 || ("position" in entry.patch || "size" in entry.patch || strictTextDraft(entry)) && [403,404].includes(error.status))) {
              if(!isSheetBodyDraft(entry)||error.status===409)await outbox.markConflict(entry,isSheetBodyDraft(entry)&&error.code==="Canvas version conflict")
              suspendForConflict("position" in entry.patch || "size" in entry.patch,strictTextDraft(entry))
            } else {
              // A successful GET does not mean writes have recovered. Keep the
              // immutable head and let the existing poll pace the next attempt.
              replayDeferred = true
              callbacksRef.current.onConnection?.("reconnecting")
            }
            if (error instanceof JazzCanvasApiError &&
                (error.status === 401 || error.status === 403)) {
              try { await refresh("access-check") }
              catch (readError) { if (closeRevokedBoard(readError)) return }
            }
            return
          }
        }
        if (disposed || accessClosed || blocked) return
        await journalQueue
        const remaining = await outbox.list(scope)
        if (remaining.some((entry) => entry.state === "conflict")) {
          suspendForConflict()
          return
        }
        if (remaining.length > 0) return
        while (dirty.size > 0 && !disposed && !blocked) {
          const ids = [...dirty]
          dirty.clear()
          const nodeById = new Map(store.getAllNodes().map((node) => [String(node.id), node]))
          const edgeById = new Map(store.getAllEdges().map((edge) => [String(edge.id), edge]))
          // Create nodes before links. Delete links before their endpoint nodes.
          const priority = (id: string): number => {
            if (nodeById.has(id)) return 0
            if (edgeById.has(id)) return 1
            if (versions.get(id)?.kind === "link") return 2
            return 3
          }
          ids.sort((a, b) => priority(a) - priority(b))
          for (const id of ids) {
            if (disposed || accessClosed || blocked) return
            attempted = true
            const current = versions.get(id)
            const node = nodeById.get(id)
            const edge = edgeById.get(id)
            try {
              if (node || edge) {
                const kind = node ? "node" : "link"
                const payload = (node ? nodeToNote(node) : edgeToLink(edge!, nodeById)) as unknown as Record<string, unknown>
                // Only an actual local node creation can correlate an initially
                // unconfirmed textarea with its own accepted v1, not a readback.
                const acknowledgeOwnCreate = !current && node ? lease?.prepareOwnCreate(id, scope.accountId, payload) : undefined
                const result = current
                  ? await updateJazzCanvasEntity(boardId, id, current.version, payload)
                  : acknowledgeOwnCreate
                    ? await createJazzCanvasEntity(boardId, kind, payload, scope.accountId)
                    : await createJazzCanvasEntity(boardId, kind, payload)
                acknowledgeOwnCreate?.(result)
                versions.set(id, result)
              } else if (current) {
                await deleteJazzCanvasEntity(boardId, id, current.version)
                versions.delete(id)
              }
            } catch (error) {
              // Read authorization decides revocation; a write 403 may merely
              // mean an editor was downgraded to a viewer.
              if (error instanceof JazzCanvasApiError &&
                  (error.status === 401 || error.status === 403)) {
                try { await refresh("access-check") }
                catch (readError) { if (closeRevokedBoard(readError)) return }
              }
              dirty.add(id)
              blocked = true
              // No blind version retry: a 409 means an external agent or human
              // edited the same entity. Keep the local scene intact for review.
              const detail = error instanceof JazzCanvasApiError
                ? (error.code ?? `Jazz ${error.operation} HTTP ${error.status}`)
                : "Jazz write failed"
              notifyRole("viewer")
              callbacksRef.current.onError(error instanceof JazzCanvasApiError && error.status === 409 && !error.code
                ? `${detail}. Another person or agent changed this card first. Editing suspended; copy your unsaved board draft before reloading. No changes were automatically overwritten.`
                : `${detail}. Editing suspended; local unsaved changes were not discarded. Copy a draft before refreshing.`
              )
              break
            }
          }
        }
      } catch (error) {
        if (!disposed && !accessClosed) {
          callbacksRef.current.onConnection?.("reconnecting")
          callbacksRef.current.onError(error instanceof Error ? error.message : "Unable to save the offline note draft")
        }
      } finally {
        busy = false
        // An in-flight canonical read may have observed state before this write completed.
        if (attempted) writeEpoch++
        if (attempted && !replayDeferred && !disposed && !accessClosed &&
            ((!blocked && dirty.size === 0) || (blocked && lease))) {
          // Read-after-write avoids regressing on an SSE snapshot captured
          // before this client finished its serial transaction(s).
          try {
            await refresh("after-write")
          } catch (error) {
            if (!closeRevokedBoard(error)) {
              callbacksRef.current.onError(
              `Jazz refresh failed: ${error instanceof Error ? error.message : "unknown error"}`,
            )
            }
          }
        }
      }
    }

    const scheduleFlush = (): void => {
      if (disposed) return
      if (debounce) clearTimeout(debounce)
      debounce = setTimeout(() => { void flush() }, 100)
    }

    const onLocalChange = store.subscribe("change", (batch) => {
      // Undo/redo and durable subtree operations use "history" origin.
      // Only remote hydration is excluded from persistence.
      if (!hydrated || blocked || exclusiveDraftFence || !currentScope() || batch.origin === "remote") return
      let hasGenericChanges = false
      for (const op of batch.ops) {
        if (op.type === "node.add" || op.type === "node.remove") {
          const id = String(op.node.id)
          lease?.retirePainted(id)
          if (op.type === "node.add" && !versions.has(id))
            lease?.beginOwnCreate(id, op.node.content ?? "")
          else lease?.retireOwnCreate(id)
          dirty.add(id)
          hasGenericChanges = true
          if (op.type === "node.remove") {
            // CanvasStore may cascade incident edges without a separate edge
            // removal op; record their deletion explicitly in Jazz.
            for (const entry of versions.values()) {
              if (entry.kind === "link" &&
                (entry.payload.source === String(op.node.id) ||
                  entry.payload.target === String(op.node.id))) dirty.add(entry.id)
            }
          }
        } else if (op.type === "edge.add" || op.type === "edge.remove") {
          dirty.add(String(op.edge.id))
          hasGenericChanges = true
        } else if (op.type === "node.update") {
          const id = String(op.id)
          const current = versions.get(id)
          if (Object.hasOwn(op.patch, "content") && op.patch.content !== op.prev.content) {
            lease?.retireOwnCreate(id)
            if (current) lease?.advancePaintedText(id, current.version, op.prev.content, op.patch.content)
            else lease?.retirePainted(id)
          }
          const patch = bodyPatchFrom(current, op)
          if (patch && current) {
            if (op.prev.content === patch.content_markdown) continue
            void journalBodyEdit(id, patch, current.version).then(() => scheduleFlush()).catch((error: unknown) => {
              callbacksRef.current.onError(error instanceof Error ? error.message : "Unable to save the offline note draft")
            })
          } else {
            dirty.add(id)
            hasGenericChanges = true
          }
        } else if (op.type === "edge.update") {
          dirty.add(String(op.id))
          hasGenericChanges = true
        }
      }
      if (hasGenericChanges) scheduleFlush()
    })

    // An initial REST load prevents an upstream SSE proxy from blocking the
    // canvas entirely. Polling is a bounded fallback for edge proxies that
    // buffer event streams (the server still uses native Jazz Db.subscribe).
    async function refresh(reason: "normal" | "poll" | "after-write" | "access-check" = "normal"): Promise<void> {
      if (!boardId || disposed || accessClosed || !currentScope() || (busy && !lease && reason !== "access-check") ||
          ((reason === "normal" || reason === "poll") && inFlight.size >= 2)) return
      const sequence = ++readSequence
      const epoch = writeEpoch
      inFlight.add(sequence)
      const stale = () => disposed || accessClosed || !currentScope() || epoch !== writeEpoch || sequence < acceptedRead
      try {
        // Even when a conflict leaves a local draft blocked, continue checking
        // the canonical READ grant. Never paint a remote snapshot over a dirty
        // or conflicted draft, but do evict the board when access is withdrawn.
        const accountId = lease ? await getOutbox().then(({ scope }) => scope.accountId, () => undefined) : undefined
        if (stale()) return
        if (accountId) lease?.bindAccountId(accountId)
        else lease?.clear()
        const snapshot = accountId ? await loadJazzCanvas(boardId, accountId) : await loadJazzCanvas(boardId)
        if (stale()) return
        if (snapshot.board_id !== boardId) throw new Error("Jazz snapshot board mismatch")
        const revision = snapshot.generation?.revision ?? -1
        if (revision < acceptedGenerationRevision || sequence <= projectionDeniedThrough) return
        // This is the account-bound, complete REST read (SSE is only an invalidation).
        // Publish canonical records independently of whether it is safe to paint the
        // editor. In particular a 409 freezes its draft, not the participant's view.
        if (lease && accountId) lease.publish(snapshot, accountId)
        acceptedRead = sequence
        acceptedGenerationRevision = revision
        const resumeReplay = replayDeferred && reason === "poll" && !blocked &&
          snapshot.public_read !== true && (snapshot.role === "owner" || snapshot.role === "member")
        callbacksRef.current.onConnection?.(replayDeferred ? "reconnecting" : "live")
        const canPaint = !busy && !blocked && dirty.size === 0 && reason !== "access-check"
        const superseded = () => stale() || sequence <= projectionDeniedThrough
        if (canPaint && !await applySnapshot(snapshot, superseded)) return
        if (superseded()) return
        lastReadError = ""
        // A separate dirty edit prevents repainting, not replay. The normal
        // flush drains the journal before persisting any such canvas edit.
        if (resumeReplay) replayDeferred = false
        if (canPaint || resumeReplay) void flush()
      } catch (error) {
        // A superseded board read cannot repaint, but an authorization denial
        // in this still-mounted account scope must never leave the applet's
        // last projection visible. Only an accepted authorized read restores it.
        if (!disposed && !accessClosed && currentScope() && error instanceof JazzCanvasApiError &&
            (error.status === 401 || error.status === 403)) {
          projectionDeniedThrough = readSequence
          lease?.clear()
        }
        if (stale()) return
        if (closeRevokedBoard(error)) return
        if (reason === "access-check") return
        if (!disposed) callbacksRef.current.onConnection?.("reconnecting")
        // A hydrated community board already exposes recovery via its connection
        // indicator. Do not mask initial-load, HTTP, decoding or write failures.
        if (lease && hydrated && error instanceof JazzCanvasReadNetworkError) return
        const message = error instanceof Error ? error.message : "Jazz canvas unavailable"
        if (message !== lastReadError) callbacksRef.current.onError(message)
        lastReadError = message
      } finally {
        inFlight.delete(sequence)
      }
    }

    const uncertainSheetDeletes = new Map<string, SheetSubtreeCommand>()
    let sheetConfirmPending: ReturnType<typeof useToolConfirm.getState>["pending"] = null
    const canDeleteSheet = () => !disposed && !accessClosed && !blocked && !exclusiveDraftFence &&
      dirty.size === 0 && !busy && hydrated && navigator.onLine &&
      (snapshotRole === "owner" || snapshotRole === "member")
    const unregisterSheetDelete = installJazzSheetDeleteHandler(store, async (roots) => {
      const norm = (id: string) => id.replaceAll("-", "").toLowerCase()
      const rootNodes = roots.map((id) => store.getNode(id))
      const sheetRoots = rootNodes.filter((node) => node?.type === "sheet")
      if (sheetRoots.length === 0) return false
      const fail = (message: string): true => { if (!disposed) callbacksRef.current.onError(message); return true }
      if (roots.length !== 1) return fail("Select one Sheet at a time to delete its subtree.")
      const root = rootNodes[0]
      if (!root || root.type !== "sheet") return false
      if (!canDeleteSheet())
        return fail("This Sheet cannot be deleted while the board is syncing, blocked, or read-only.")
      const rootRecord = [...versions.values()].find(record => norm(record.id) === norm(String(root.id)))
      if (!rootRecord || rootRecord.kind !== "node" || rootRecord.payload.type !== "note" ||
          !rootRecord.payload.style || typeof rootRecord.payload.style !== "object" ||
          (rootRecord.payload.style as Record<string, unknown>).type !== "sheet")
        return fail("The current canonical Sheet record is unavailable.")
      const records = [...versions.values()]
      const nodes = records.filter(record => record.kind === "node")
      const descendantIds = new Set([norm(rootRecord.id)])
      let changed = true
      while (changed) {
        changed = false
        for (const record of nodes) {
          const parent = record.payload.sheetParentId
          if (typeof parent === "string" && [...descendantIds].some(id => id === norm(parent)) && !descendantIds.has(norm(record.id))) {
            descendantIds.add(norm(record.id)); changed = true
          }
        }
      }
      const subtreeNodeIds = nodes.filter(record => descendantIds.has(norm(record.id)))
      const malformed = subtreeNodeIds.some(record => record.payload.type !== "note" ||
        !record.payload.style || typeof record.payload.style !== "object" ||
        (record.payload.style as Record<string, unknown>).type !== "sheet" ||
        record.boardId !== boardId || record.payload.graphUid !== boardId)
      if (malformed) return fail("The Sheet hierarchy contains a non-Sheet or out-of-board record; deletion was refused.")
      const parentById = new Map(nodes.map(record => [norm(record.id), typeof record.payload.sheetParentId === "string" ? norm(record.payload.sheetParentId) : null]))
      for (const id of descendantIds) {
        const path = new Set<string>()
        let current: string | null = id
        while (current && descendantIds.has(current)) {
          if (path.has(current)) return fail("The Sheet hierarchy contains a cycle; deletion was refused.")
          path.add(current)
          current = parentById.get(current) ?? null
        }
      }
      const links = records.filter(record => record.kind === "link" &&
        [record.payload.source, record.payload.target].some(value => typeof value === "string" && descendantIds.has(norm(value))))
      const nonempty = subtreeNodeIds.length > 1 || links.length > 0
      if (!nonempty && !uncertainSheetDeletes.has(norm(rootRecord.id))) return false
      if (subtreeNodeIds.length + links.length > 100) return fail("This Sheet subtree exceeds the 100 entity command limit.")
      const approved = [...subtreeNodeIds, ...links].sort((a,b) => norm(a.id).localeCompare(norm(b.id)))
      const command: SheetSubtreeCommand = uncertainSheetDeletes.get(norm(rootRecord.id)) ?? {
        root_id: rootRecord.id,
        entities: approved.map(record => ({ entity_id: record.id, expected_version: record.version })),
        request_id: crypto.randomUUID().replaceAll("-", ""),
      }
      if (useToolConfirm.getState().pending) return fail("Another confirmation is open.")
      const approval = useToolConfirm.getState().request({ name: "delete_sheet_subtree", args: structuredClone(command) as unknown as Record<string, unknown> })
      sheetConfirmPending = useToolConfirm.getState().pending
      const decision = await approval
      sheetConfirmPending = null
      if (decision !== "once") return true
      let acquired = false
      try {
        if (!canDeleteSheet()) return fail("The board changed state before deletion; nothing was removed.")
        const { scope } = await getOutbox()
        const identity = await currentJazzIdentity()
        const journal = await pendingJournal()
        if (!identity || identity.accountId !== scope.accountId || journal.length || !canDeleteSheet())
          return fail("The board identity, permissions, or pending edits changed. Nothing was removed.")
        busy = true
        acquired = true
        writeEpoch++
        const receipt = await deleteJazzSheetSubtree(boardId, command)
        const expected = command.entities.map(record => [norm(record.entity_id), record.expected_version + 1, identity.accountId]).sort((a,b) => String(a[0]).localeCompare(String(b[0])))
        const actual = receipt.entities.map(record => [norm(record.id), record.version, record.updatedBy]).sort((a,b) => String(a[0]).localeCompare(String(b[0])))
        if (!receipt.receiptId || typeof receipt.replayed !== "boolean" ||
          JSON.stringify(expected) !== JSON.stringify(actual) || receipt.entities.some(record => record.deleted !== true))
          throw new Error("Sheet deletion receipt did not match the approved command")
        uncertainSheetDeletes.delete(norm(rootRecord.id))
        return true
      } catch (error) {
        if (acquired && (!(error instanceof JazzCanvasApiError) || error.status >= 500)) {
          uncertainSheetDeletes.set(norm(rootRecord.id), structuredClone(command))
          return fail("Sheet deletion outcome unknown. Retry the same approved command to verify it.")
        }
        if (acquired) uncertainSheetDeletes.delete(norm(rootRecord.id))
        return fail(error instanceof Error ? error.message : "Unable to delete Sheet subtree")
      } finally {
        if (acquired) {
          busy = false
          writeEpoch++
          appliedSignature = null
          if (!disposed && !accessClosed) void refresh("after-write")
        }
      }
    })
    void refresh()
    const fallbackPoll = setInterval(() => { void refresh("poll") }, 1500)

    // Jazz Db.subscribe drives this authenticated SSE stream. Stream initial
    // events are full snapshots; on reconnection the same projection converges.
    const unsubscribe = subscribeJazzCanvas(boardId, () => {
      if (disposed || accessClosed) return
      void refresh()
    }, (error) => {
      // A transient SSE disconnection is not fatal while authenticated REST
      // refresh is still available. The polling fallback keeps peers current.
      if (!disposed && !hydrated) callbacksRef.current.onError(error.message)
    })

    return () => {
      disposed = true
      clearInterval(fallbackPoll)
      if (debounce) clearTimeout(debounce)
      unsubscribe()
      if (sheetConfirmPending && useToolConfirm.getState().pending === sheetConfirmPending) useToolConfirm.getState().resolve("deny")
      unregisterSheetDelete()
      onLocalChange()
      setGenerationActive(store, false)
    }
  }, [store, boardId, enabled, rootId])
}
