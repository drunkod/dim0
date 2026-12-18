import { useEffect, useRef, useState } from "react"
import { getLocalStores } from "@/features/local-stores"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { loadJazzCanvas } from "./jazz-canvas-api"
import { readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReparentJournal, type ReparentEntry } from "./jazz-offline-reparent-journal"
import { notifyOfflineReparent, watchOfflineReparent } from "./jazz-offline-reparent-notify"
import { replayOfflineReparent } from "./jazz-offline-reparent-replay"
import type { ReplicaScope } from "./jazz-offline-replica"


/** The downloaded role permits local drafts only. Replay rechecks live access. */
export function allowsLocalDrafts({ snapshot }: JazzBoardReplicaRecord, online: boolean) {
  return !online && snapshot.public_read !== true && (snapshot.role === "owner" || snapshot.role === "member")
}


export const scopeId = ({ subjectId, accountId, boardId }: ReplicaScope) => JSON.stringify([subjectId, accountId, boardId])


/** Never offer a structural edit from a stale or foreign download. */
export function ownsCopy(record: JazzBoardReplicaRecord, scope: ReplicaScope) {
  return record.id === scopeId(scope) && scopeId(record) === record.id &&
    record.snapshot.board_id === scope.boardId && sameOfflineIdentity(scope, readOfflineIdentity()) &&
    allowsLocalDrafts(record, false)
}


type MoveState = { key: string, entry: ReparentEntry | null, error?: boolean }


/** A compatible drain-only build keeps the v11 reader and replay intact. */
const allowsNewFolderMoves = () => import.meta.env.VITE_DIM0_NEW_OFFLINE_FOLDER_MOVES !== "0"


/** Subscribe once per open board, not per folder. Only reconnect, reopen and
 * explicit retry authorize one replay; notifications merely invalidate reads. */
export function useOfflineFolderMove(scope: ReplicaScope | null, online: boolean, reloadReplica: () => void) {
  const { subjectId, accountId, boardId } = scope ?? {}
  const [state, setState] = useState<MoveState>()
  const [retry, setRetry] = useState(0)
  const [writing, setWriting] = useState(false)
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)
  const tried = useRef<string | null>(null)
  const busy = useRef(false)
  const key = scope && scopeId(scope)
  const current = state?.key === key ? state : undefined

  useEffect(() => {
    if (!online) tried.current = null
    if (!subjectId || !accountId || !boardId || !key) return
    const exact = { subjectId, accountId, boardId }
    let active = true
    let generation = 0
    const valid = () => active && navigator.onLine === online && sameOfflineIdentity(exact, readOfflineIdentity())
    const read = async (mayReplay: boolean) => {
      const turn = ++generation
      try {
        const { engine } = await getLocalStores()
        if (!valid()) return
        const entry = await new JazzOfflineReparentJournal(engine).read(exact)
        if (!valid() || turn !== generation) return
        if (entry && scopeId(entry) !== key) throw Error("Unexpected offline journal scope")
        setState({ key, entry })
        if (!mayReplay || !online || !entry || entry.state === "conflict") return
        const attempt = JSON.stringify([key, entry.requestId, retry])
        if (tried.current === attempt) return
        tried.current = attempt
        setSending(true)
        try {
          await replayOfflineReparent(exact)
        } finally {
          if (valid()) {
            setSending(false)
            void read(false)
          }
        }
      } catch {
        if (valid() && turn === generation) setState({ key, entry: null, error: true })
      }
    }
    const stop = watchOfflineReparent(exact, committed => {
      if (!valid()) return
      if (committed) reloadReplica()
      else void read(false)
    })
    setSending(false)
    setFailed(false)
    void read(true)
    return () => { active = false; stop() }
  }, [subjectId, accountId, boardId, key, online, retry, reloadReplica])

  /** Recheck identity and connectivity inside the journal transaction as well. */
  const write = async (record: JazzBoardReplicaRecord, action:
    { kind: "save", note: string, target: string } | { kind: "cancel" | "resolve", entry: ReparentEntry }) => {
    if (!scope || busy.current || !current || current.error || sending) return
    const guard = () => {
      if (navigator.onLine !== (action.kind === "resolve") || !ownsCopy(record, scope)) throw Error("Offline copy changed")
      if (action.kind === "save" && !allowsNewFolderMoves()) throw Error("New offline folder moves are paused")
    }
    let committed = false
    busy.current = true
    setWriting(true)
    setFailed(false)
    try {
      guard()
      const { engine } = await getLocalStores()
      guard()
      const journal = new JazzOfflineReparentJournal(engine)
      if (action.kind === "save") await journal.enqueue(record, action.note, action.target, guard)
      else if (action.kind === "cancel" && action.entry.state === "pending") await journal.cancel(action.entry, guard)
      else if (action.kind === "resolve" && action.entry.state === "conflict") {
        // Never discard an outcome-unknown move. Fresh authority and a successful
        // atomic refresh are prerequisites for clearing a definitive rejection.
        const verifyWriter = async () => {
          const identity = await currentJazzIdentity()
          guard()
          if (identity?.id !== scope.subjectId || identity.accountId !== scope.accountId)
            throw Error("Session changed")
        }
        await verifyWriter()
        const fresh = await loadJazzCanvas(scope.boardId, scope.accountId)
        if (fresh.board_id !== scope.boardId || fresh.public_read === true ||
            (fresh.role !== "owner" && fresh.role !== "member")) throw Error("Refresh denied")
        await verifyWriter()
        await journal.resolveConflict(action.entry, record, fresh, guard)
        committed = true
      }
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setWriting(false)
      notifyOfflineReparent(scope, committed)
    }
  }

  const journalClear = !!current && !current.error && !current.entry && !writing
  return {
    entry: current?.entry, journalClear, canStartFolderMove: journalClear && allowsNewFolderMoves(),
    busy: writing || sending, failed: failed || current?.error, write,
    retry: () => setRetry(value => value + 1),
  }
}


export type FolderMove = ReturnType<typeof useOfflineFolderMove>
