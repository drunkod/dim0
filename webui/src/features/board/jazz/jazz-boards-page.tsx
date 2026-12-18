import { useCopy } from "@/i18n"
import {requestJazzBillingRefresh,useJazzBilling} from "@/features/user-settings/api/jazz-billing-context"
import {syncedBoardQuotaReached} from "@/features/user-settings/api/jazz-billing"
import { JazzLogoutButton } from "@/features/signin/components/jazz-logout-button"
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { useNavigate } from "@tanstack/react-router"
import {
  currentJazzIdentity,
  readPendingJazzInvitation, clearPendingJazzInvitation,
  continueJazzOAuth, type JazzIdentity,
} from "./jazz-auth-client"
import { continueJazzSignIn } from "./jazz-invite-lifecycle"
import { listJazzDirectory, type JazzDirectoryBoard } from "./jazz-board-directory"
import { offlineIdentityEvent, offlineIdentityKey } from "./jazz-offline-identity"
import {canPromoteLocalJazzBoard,promoteLocalJazzBoard} from "./promote-local-jazz-board"
import { useLocalBoards } from "../local/use-local-boards"
import { LocalBoardCard, NewLocalBoardCard } from "../local/local-dashboard"
import { BoardCatalogueSection, BoardCatalogueCell } from "../screens/boards-home"
import { BoardKindBadge } from "../components/board-kind-badge"
import { boardCardFrame } from "../components/board-card"
import { cn } from "@/lib/utils"
import { CloudCheckIcon } from "@/components/icons"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


/** Match both halves of the identity returned by the online account route. */
function sameAccount(a: JazzIdentity | null | undefined, b: JazzIdentity | null | undefined) {
  return !!a && !!b && a.id === b.id && a.accountId === b.accountId
}


/**
 * Board list and invitation recovery for signed-in members.
 * Does not load the old Patchboard application or legacy Dim0 SQL endpoints.
 */
export function JazzBoardsPage() {
  const { t } = useCopy()
  const navigate = useNavigate()
  const [session, setSession] = useState<JazzIdentity | null | undefined>(undefined)
  // The object is also the lifetime token: leaving and returning to A creates a
  // new object, so work from the first A session cannot update the second.
  const activeSession = useRef<JazzIdentity | null>(null)
  const refreshSession = useRef<((invalidate?: boolean) => void) | null>(null)
  const [boards, setBoards] = useState<JazzDirectoryBoard[]>([])
  const billing=useJazzBilling()
  const sameSession = sameAccount(session, billing.identity)
  const billingIdentityChanged = !!billing.identity && !sameSession
  const summary = sameSession ? billing.summary : null
  const quotaReached=syncedBoardQuotaReached(summary)
  // Keep the 402 only for the lifetime that received it. A failed quota read
  // cannot lift that refusal; a newer verified read showing room can.
  const [quotaRefusedFor, setQuotaRefusedFor] = useState<{ requester: JazzIdentity; revision: number } | null>(null)
  const confirmedSinceRefusal = !!quotaRefusedFor && !!summary && billing.status === "ready"
    && (billing.refreshRevision ?? 0) >= quotaRefusedFor.revision
  const quotaRefused = !!session && quotaRefusedFor?.requester === session
    && !billingIdentityChanged && billing.status !== "signed-out"
    && (!confirmedSinceRefusal || quotaReached)
  const awaitingQuota = quotaRefused && !confirmedSinceRefusal
  useEffect(() => { if (quotaRefusedFor && !quotaRefused) setQuotaRefusedFor(null) }, [quotaRefused, quotaRefusedFor])

  /** Refresh this session's quota without resubmitting its create request. */
  const refreshRefusedQuota = (requester: JazzIdentity) => {
    if (activeSession.current === requester)
      setQuotaRefusedFor({ requester, revision: requestJazzBillingRefresh() })
  }
  const local = useLocalBoards()
  const onDevice = local.boards.filter(board => board.kind === "local-only")
  const visibleBoards=boards.filter(board=>!onDevice.some(row=>row.id===board.board_id))
  const [promoting,setPromoting]=useState<string|null>(null)
  const openLocal = (id: string) => void navigate({ to: "/local/$boardId", params: { boardId: id } })
  const [title, setTitle] = useState("Untitled board")
  const titleEdited=useRef(false)
  const [boardId, setBoardId] = useState("")
  const [busy, setBusy] = useState(false)
  const creating = useRef<JazzIdentity | null>(null)
  const [error, setError] = useState("")
  const [pendingInvite, setPendingInvite] = useState(() => readPendingJazzInvitation())
  const [sessionUnavailable, setSessionUnavailable] = useState(false)
  const createBlocked = busy || billingIdentityChanged || !title.trim() || quotaReached || quotaRefused

  const openBoard = (id: string) => {
    if (!UUID.test(id)) { setError("Enter a valid Jazz board ID"); return }
    void navigate({ to: "/boards/$id", params: { id } })
  }

  const loadGeneration = useRef(0)
  /** Scope every directory read to the same account shown by the page. */
  const loadBoards = useCallback(async (requester: JazzIdentity) => {
    if (activeSession.current !== requester) return
    const run = ++loadGeneration.current
    const current = () => activeSession.current === requester && run === loadGeneration.current
    try {
      const result = await listJazzDirectory(undefined, requester.accountId)
      if (current()) setBoards(result)
    } catch (cause) {
      if (current()) {
        setBoards([])
        setError(cause instanceof Error ? cause.message : "Cannot load your Jazz boards")
      }
    }
  }, [])

  useEffect(() => {
    let alive = true
    let generation = 0
    let initial = true
    let lastVerified: JazzIdentity | null = null
    const clearSession = () => {
      activeSession.current = null
      loadGeneration.current++
      creating.current = null
      setSession(undefined)
      setBoards([])
      setBusy(false)
      setPromoting(null)
      setQuotaRefusedFor(null)
      setError("")
    }
    const refresh = async (invalidate = false) => {
      const run = ++generation
      if (invalidate) clearSession()
      let identity: JazzIdentity | null
      try {
        identity = await currentJazzIdentity()
      } catch {
        if (alive && run === generation) {
          clearSession()
          setSessionUnavailable(true)
          setError("Jazz sign-in unavailable")
        }
        return
      }
      if (!alive || run !== generation) return
      setSessionUnavailable(false)
      if (!identity) {
        clearSession()
        setSession(null)
        window.location.replace("/signin")
        return
      }
      if (lastVerified && !sameAccount(lastVerified, identity)) {
        setTitle("Untitled board")
        titleEdited.current = false
        setBoardId("")
      }
      lastVerified = identity
      const existing = activeSession.current
      const requester = existing && sameAccount(existing, identity) ? existing : identity
      if (requester !== existing) {
        clearSession()
        activeSession.current = requester
        setSession(requester)
      }
      if (!initial) {
        await loadBoards(requester)
        return
      }
      initial = false
      // Consent and invite review are entry actions, never automatic on refresh.
      try {
        const outcome = await continueJazzSignIn(continueJazzOAuth,
          () => Boolean(readPendingJazzInvitation()), () => loadBoards(requester))
        if (activeSession.current === requester && outcome.status === "pending") {
          setPendingInvite(readPendingJazzInvitation())
        }
      } catch (cause) {
        if (activeSession.current === requester) {
          setError(cause instanceof Error ? cause.message : "Unable to load Jazz boards")
        }
      }
    }
    const invalidate = () => { void refresh(true) }
    const storage = (event: StorageEvent) => {
      if (event.key === offlineIdentityKey || event.key === null) invalidate()
    }
    const visible = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    const reloadCatalogue = () => {
      const requester = activeSession.current
      if (requester && document.visibilityState === "visible") void loadBoards(requester)
    }
    refreshSession.current = (invalidate = false) => { void refresh(invalidate) }
    window.addEventListener(offlineIdentityEvent, invalidate)
    window.addEventListener("storage", storage)
    window.addEventListener("focus", visible)
    window.addEventListener("sashai:jazz-board-title-changed", reloadCatalogue)
    document.addEventListener("visibilitychange", visible)
    void refresh()
    return () => {
      alive = false
      activeSession.current = null
      refreshSession.current = null
      window.removeEventListener(offlineIdentityEvent, invalidate)
      window.removeEventListener("storage", storage)
      window.removeEventListener("focus", visible)
      window.removeEventListener("sashai:jazz-board-title-changed", reloadCatalogue)
      document.removeEventListener("visibilitychange", visible)
    }
  }, [loadBoards])

  const promote = async (id:string) => {
    if(!session||activeSession.current!==session||billingIdentityChanged||promoting||!canPromoteLocalJazzBoard())return
    setPromoting(id);setError("")
    try{
      const result=await promoteLocalJazzBoard(id,session)
      window.dispatchEvent(new Event("sashai:local-board-adopted"))
      try { localStorage.setItem("sashai:local-board-adopted", crypto.randomUUID()) } catch { /* focus refresh remains available */ }
      await local.refresh()
      if(activeSession.current!==session)return
      await loadBoards(session)
      window.dispatchEvent(new Event("sashai:jazz-board-title-changed"))
      if(activeSession.current===session)openBoard(result.boardId)
    }catch(cause){if(activeSession.current===session)setError(cause instanceof Error?t(cause.message):t("Could not enable sync"))}
    finally{await local.refresh().catch(()=>{});if(activeSession.current===session)setPromoting(null)}
  }

  const createBoard = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const requester = session
    if (!requester || activeSession.current !== requester || creating.current || createBlocked) return
    creating.current = requester
    setBusy(true)
    setQuotaRefusedFor(null)
    setError("")
    try {
      const response = await fetch("/patchboard-private/api/boards", {
        method: "POST", credentials: "include",
        headers: { "content-type": "application/json", "X-Expected-Account-Id": requester.accountId },
        body: JSON.stringify({ title: title.trim(),title_origin:!titleEdited.current&&title.trim()==="Untitled board"?"default":"user" }),
      })
      if (activeSession.current !== requester) return
      if (response.status === 401 || response.status === 403) {
        const body: { error?: string } | null = response.status === 403 ? await response.json().catch(() => null) : null
        if (activeSession.current !== requester) return
        if (response.status === 401 || body?.error === "ACCOUNT_CHANGED") {
          refreshSession.current?.(true)
          return
        }
      }
      if (response.status === 402) {
        refreshRefusedQuota(requester)
        if (document.visibilityState === "visible") void loadBoards(requester)
        return
      }
      if (!response.ok) throw new Error("Could not create board (HTTP " + response.status + ")")
      const created = await response.json() as { board_id?: string }
      if (activeSession.current !== requester) return
      if (!created.board_id || !UUID.test(created.board_id)) throw new Error("Invalid new board ID")
      openBoard(created.board_id)
    } catch (cause) {
      if (activeSession.current === requester) setError(cause instanceof Error ? cause.message : "Could not create board")
    } finally {
      if (creating.current === requester) {
        creating.current = null
        setBusy(false)
      }
    }
  }

  const reviewInvite = () => {
    if (!session || activeSession.current !== session || billingIdentityChanged || busy) return
    const current = readPendingJazzInvitation()
    if (!current) { setPendingInvite(null); return }
    // Fragment never travels in HTTP referrer/server request URL. The landing
    // page validates the token and role; only the user-selected Accept calls
    // /api/join. Do NOT do it on page load or after passkey sign-in.
    const destination = new URL("/jazz-invite/" + current.boardId, location.origin)
    destination.hash = "invite=" + encodeURIComponent(current.token)
    location.assign(destination.href)
  }

  const cancelInvite = () => {
    clearPendingJazzInvitation()
    setPendingInvite(null)
    setError("")
    if (session) void loadBoards(session)
  }

  return (
    <div className="absolute inset-0 overflow-y-auto overscroll-contain">
    <main className="mx-auto flex min-h-full w-full max-w-5xl flex-col gap-5 px-6 py-16 text-foreground">
      <h1 className="text-3xl font-semibold">{t("Boards")}</h1>
      {new URLSearchParams(window.location.search).get("access") === "removed" && (
        <p role="alert" className="rounded-lg border border-destructive px-4 py-3 text-sm text-destructive">
          {t("Access to that board was removed. Ask the owner to invite you again.")}
        </p>
      )}
      {pendingInvite && (
        <div role="status" className="rounded-lg border bg-muted/30 p-3 text-sm">
          {session ? t("Invitation pending. Review the role and explicitly accept, or cancel to continue without joining.") :
            t("Your invitation is ready. Sign in to review it before joining.")}
          {session && <div className="mt-2 flex gap-3">
            <button type="button" disabled={busy} onClick={reviewInvite}
              className="underline underline-offset-2">{t("Review invitation")}</button>
            <button type="button" disabled={busy} onClick={cancelInvite}
              className="underline underline-offset-2">{t("Cancel invitation")}</button>
          </div>}
        </div>
      )}
      {error && <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">{error}</p>}
      {session === undefined ? (
        <div role="status" className="text-sm">{t("Checking Jazz session…")}
          {sessionUnavailable && <button type="button" className="ml-2 underline"
            onClick={() => window.location.reload()}>{t("Retry connection")}</button>}
        </div>
      ) : session && (
        <>
          <div className="flex items-center justify-between gap-3 text-sm">
            <p role="status">{t("Signed in as")} <strong>{session.name}</strong></p>
            <div className="flex items-center gap-3">
              <a href="/offline" className="underline underline-offset-2">{t("Downloaded boards")}</a>
              <a href="/settings" className="underline underline-offset-2">{t("Account settings")}</a>
              <JazzLogoutButton />
            </div>
          </div>
          <BoardCatalogueSection title={t("On this device")} hint={t("Private to this browser — no account needed")}
            footer={local.ready && onDevice.length === 0 ? t("No local boards yet — create one above.") : null}>
            <BoardCatalogueCell>
              <NewLocalBoardCard onClick={() => { void local.createBoard(t("Untitled board")).then(board => { if (board) openLocal(board.id) }) }} />
            </BoardCatalogueCell>
            {onDevice.map(board => <BoardCatalogueCell key={board.id}>
              <LocalBoardCard board={board} onOpen={() => openLocal(board.id)}
                onDelete={() => void local.deleteBoard(board.id).catch(cause=>setError(cause instanceof Error?t(cause.message):t("Could not delete board")))} onRename={title => void local.renameBoard(board.id,title).catch(cause=>setError(cause instanceof Error?t(cause.message):t("Could not rename board")))}
                onEnableSync={canPromoteLocalJazzBoard()?()=>void promote(board.id):undefined} syncing={promoting===board.id}
                pendingSync={local.pendingSyncIds.has(board.id)} />
            </BoardCatalogueCell>)}
          </BoardCatalogueSection>
          <BoardCatalogueSection title={t("Your boards")} hint={t("Backed up, multi-device, shareable")}
            footer={visibleBoards.length === 0 ? t("No synced boards yet.") : null}>
            {visibleBoards.map(board => <BoardCatalogueCell key={board.board_id}>
              <button type="button" onClick={() => openBoard(board.board_id)}
                className={cn(boardCardFrame,"max-w-full text-left")}>
                <span className="flex h-40 w-full items-center justify-center rounded-md bg-muted/40">
                  <CloudCheckIcon className="size-10 text-muted-foreground/30" />
                </span>
                <span className="p-2 w-full min-w-0">
                  <span className="block truncate font-medium text-sm">{board.title}</span>
                  <span className="mt-1 flex items-center justify-between gap-2">
                    <BoardKindBadge kind="synced" />
                    <span className="text-xs text-muted-foreground">{board.role === "owner" ? t("Owner") : board.role === "editor" ? t("Editor") : t("Viewer")}</span>
                  </span>
                </span>
              </button>
            </BoardCatalogueCell>)}
          </BoardCatalogueSection>
          <form onSubmit={(event) => void createBoard(event)} className="flex max-w-xl flex-col gap-3">
            <label htmlFor="jazz-board-title" className="font-medium">{t("Create a board")}</label>
            <input id="jazz-board-title" className="rounded-lg border bg-background px-3 py-3"
              value={title} maxLength={80} onChange={(event) => {titleEdited.current=true;setTitle(event.target.value)}} />
            {!awaitingQuota&&summary?.billing_enabled&&summary.owned_board_limit!==null&&<p className="text-sm text-muted-foreground">{t("Synced boards")}: {summary.owned_boards} / {summary.owned_board_limit}</p>}
            {(quotaReached||quotaRefused)&&<p role={awaitingQuota?"alert":"status"} className="text-sm">{t("Synced-board limit reached. Delete a synced board to continue.")}</p>}
            {awaitingQuota && billing.status === "unavailable" && (
              <p className="text-sm">{t("Billing summary unavailable")}{" "}
                <button type="button" className="underline" onClick={() => refreshRefusedQuota(session)}>
                  {t("Retry connection")}
                </button>
              </p>
            )}
            <button type="submit" disabled={createBlocked}
              className="rounded-lg bg-primary px-4 py-3 font-medium text-primary-foreground disabled:opacity-50">
              {busy ? t("Creating…") : t("Create board")}
            </button>
          </form>
          <form onSubmit={(event) => { event.preventDefault(); openBoard(boardId.trim()) }}
            className="flex max-w-xl flex-col gap-2">
            <label htmlFor="jazz-board-id" className="text-sm font-medium">{t("Open by board ID")}</label>
            <input id="jazz-board-id" className="rounded-lg border bg-background px-3 py-3"
              value={boardId} placeholder={t("Board UUID")} onChange={(event) => setBoardId(event.target.value)} />
            <button type="submit" className="rounded-lg border px-4 py-3 font-medium">{t("Open board")}</button>
          </form>
        </>
      )}
    </main>
    </div>
  )
}
