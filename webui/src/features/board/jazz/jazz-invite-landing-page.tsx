import { useCopy } from "@/i18n"
import { boardHrefAfterJoin, hasCommunityPageIntent } from "@/features/sharing/community-invite-intent"
import { useEffect, useState } from "react"
import { useLocation, useParams } from "@tanstack/react-router"
import { AccountCard } from "@/features/signin/components/account-card"
import { Button } from "@/components/ui/button"
import { Status as InviteStatus, SignInPanel, ReadyPanel, ErrorPanel } from "@/features/sharing/screens/invite-panels"
import { clearPendingJazzInvitation, currentJazzIdentity, redeemPendingJazzInvitation, savePendingJazzInvitation } from "./jazz-auth-client"

type Status = "loading" | "signed-out" | "ready" | "joining" | "invalid" | "retry"
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const tokenFormat = /^[\w-]{43}$/

/** Anyone can open the URL, but Jazz membership is created by the signed-in server. */
export function JazzInviteLandingPage() {
  const params = useParams({ strict: false }) as { id?: string }
  const boardId = params.id ?? ""
  const href = useLocation({ select: location => location.href })
  return <JazzInviteVisit key={href} boardId={boardId} />
}

function JazzInviteVisit({ boardId }: { boardId: string }) {
  const { t } = useCopy()
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("invite") ?? "")
  const [status, setStatus] = useState<Status>("loading")
  const [role, setRole] = useState<"member" | "viewer">()
  const [error, setError] = useState("")
  const [retryJoin, setRetryJoin] = useState(false)

  useEffect(() => {
    if (!uuid.test(boardId) || !tokenFormat.test(token)) {
      setStatus("invalid")
      setError("This invitation URL is incomplete. Ask the owner to create a new link.")
      return
    }
    let cancelled = false
    void (async () => {
      const identity = await currentJazzIdentity()
      if (cancelled) return
      if (!identity) { setStatus("signed-out"); return }
      const response = await fetch("/patchboard-private/api/invites/preview", {
        method: "POST", credentials: "include", headers: { "content-type": "application/json" },
        body: JSON.stringify({ board_id: boardId, token }),
      })
      if (cancelled) return
      if (response.status === 404) {
        clearPendingJazzInvitation({boardId,token})
        setError("This invitation has expired or been revoked. Ask the owner for a fresh link.")
        setStatus("invalid")
        return
      }
      if (!response.ok) throw new Error("Invitation unavailable")
      const info = await response.json() as { role: "editor" | "viewer" }
      if (cancelled) return
      setRole(info.role === "editor" ? "member" : "viewer")
      setStatus("ready")
    })().catch(() => {
      if (!cancelled) {
        setRetryJoin(false)
        setError("Could not check your account or this invitation. Retry when connected.")
        setStatus("retry")
      }
    })
    return () => { cancelled = true }
  }, [boardId, token])

  const communityPage = hasCommunityPageIntent(new URLSearchParams(location.search))
  const remember = () => {
    // Preserve the secret in this tab, not in the server request URL or referrer.
    savePendingJazzInvitation(boardId, token, communityPage ? "page" : undefined)
  }
  const signIn = () => {
    remember()
    window.location.assign("/signin")
  }

  const accept = async () => {
    const intent = new URLSearchParams(location.search)
    setStatus("joining")
    setError("")
    try {
      savePendingJazzInvitation(boardId, token)
      const result = await redeemPendingJazzInvitation()
      if (result.status === "joined") window.location.replace(boardHrefAfterJoin(result.boardId, intent))
      else if (result.status === "invalid" || result.status === "retryable") {
        setError(result.message)
        setRetryJoin(result.status === "retryable")
        setStatus(result.status === "invalid" ? "invalid" : "retry")
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not join board")
      setRetryJoin(true)
      setStatus("retry")
    }
  }

  const cancel = () => {
    // A stale invitation request must never erase a different link opened
    // in the same tab while the request was in flight.
    clearPendingJazzInvitation({ boardId, token })
    window.location.replace("/boards")
  }

  const retry = () => {
    if (retryJoin) void accept()
    else window.location.reload()
  }

  const retryHttp = error.match(/^Could not join board \(HTTP (\d+)\)\. Retry or cancel the invitation\.$/)
  const retryMessage = retryHttp
    ? t("Could not join board (HTTP {{status}}). Retry or cancel the invitation.", { status: retryHttp[1] })
    : error === "Could not check your account or this invitation. Retry when connected." ||
      error === "Invitation service unavailable. Retry when connected or cancel the invitation." ||
      error === "Could not join board"
      ? t(error)
      : error || t("Invitation service unavailable.")

  return (
    <main className="mx-auto max-w-md p-6">
      <AccountCard mode="invite">
        {status === "loading" && <InviteStatus text={t("Checking invitation…")} />}
        {status === "signed-out" && <SignInPanel onGoSignIn={signIn} signup={{ href: "/signup", remember }} communityPage={communityPage} />}
        {status === "ready" && <div className="space-y-3"><ReadyPanel localize communityPage={communityPage} role={role} onOpen={() => void accept()} /><Button variant="outline" className="w-full" onClick={cancel}>{t("Cancel invitation")}</Button></div>}
        {status === "joining" && <InviteStatus text={t("Joining the board…")} />}
        {status === "invalid" && <ErrorPanel localize message={t(error)} onGoHome={() => location.assign("/boards")} />}
        {status === "retry" && <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">{retryMessage}</p>
          <div className="flex gap-3">
            <Button onClick={retry}>{t("Retry invitation")}</Button>
            <Button variant="outline" onClick={cancel}>{t("Cancel invitation")}</Button>
          </div>
        </div>}
        {error && status !== "invalid" && status !== "retry" && <p role="alert">{error}</p>}
      </AccountCard>
    </main>
  )
}
