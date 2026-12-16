import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { bindPasskeyVisit, usePasskeyVisit } from "@/features/board/jazz/use-passkey-visit"
import { useCopy } from "@/i18n"
import { Button } from "@/components/ui/button"
import {jazzPasskeyReturn} from "./passkey-return"
import { continueJazzOAuth, createJazzAccount, currentJazzIdentity, IdentityUnavailable, JazzSessionPending, readPendingJazzInvitation, signInToJazz } from "@/features/board/jazz/jazz-auth-client"


/** Continue OAuth first, review an explicit pending invitation, then honor a safe local return. */
function enterWorkspace() {
  if (continueJazzOAuth()) return
  const pending=readPendingJazzInvitation()
  if(pending){
    // Original Dim0 returned to the landing after sign-in. Keep the opaque
    // secret in this tab's fragment; only the landing's Accept can join.
    const target=new URL("/jazz-invite/"+pending.boardId,location.origin)
    target.hash="invite="+encodeURIComponent(pending.token)
    location.replace(target.href)
    return
  }
  const target=jazzPasskeyReturn(new URLSearchParams(location.search).get("next"),location.origin)
  if(target){
    location.replace(target.href)
    return
  }
  location.replace("/boards")
}


/** Keep continuations local to the exact route, including OAuth and next parameters. */
export function PasskeyForm({ mode }: { mode: "signin" | "signup" }) {
  const { key } = usePasskeyVisit()
  return <PasskeyCard key={mode + key} signup={mode === "signup"} />
}


/** Initial session reads and provider-verified passkey continuations stay separate. */
function PasskeyCard({ signup }: { signup: boolean }) {
  const { t } = useCopy()
  const [href] = useState(() => location.href)
  const scope = useRef<AbortController | null>(null)
  const locked = useRef(false)
  const [busy, setBusy] = useState(true)
  const [pending, setPending] = useState<JazzSessionPending | null>(null)
  const [error, setError] = useState<"account" | "account-retry" | "passkey" | null>(null)

  /** Read the current session without creating or invoking a passkey. */
  const checkAccount = useCallback(async (owner: AbortController) => {
    const stale = () => scope.current !== owner || owner.signal.aborted || href !== location.href
    if (stale() || locked.current) return
    locked.current = true
    setBusy(true)
    try {
      const identity = await currentJazzIdentity(owner.signal)
      if (stale()) return
      if (identity) {
        enterWorkspace()
        return
      }
      setError(null)
    } catch (cause) {
      if (stale()) return
      setError(cause instanceof IdentityUnavailable ? "account-retry" : "account")
    }
    locked.current = false
    setBusy(false)
  }, [href])

  useEffect(() => {
    const owner = new AbortController()
    scope.current = owner
    locked.current = false
    void checkAccount(owner)
    return bindPasskeyVisit(owner)
  }, [checkAccount])

  // The account client invalidates the continuation on sign-out or session change.
  useEffect(() => {
    if (!pending) return
    const reset = () => {
      if (scope.current?.signal.aborted) return
      locked.current = false
      setPending(null)
      setBusy(false)
    }
    if (pending.signal.aborted) reset()
    else pending.signal.addEventListener("abort", reset)
    return () => pending.signal.removeEventListener("abort", reset)
  }, [pending])

  /** Stop late navigation before the router has unmounted this card. */
  function leave(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      scope.current?.abort()
    }
  }

  /** A synchronous lock also covers two events delivered before React disables the button. */
  async function submit() {
    const owner = scope.current
    if (!owner || locked.current || busy) return
    const stale = () => owner.signal.aborted || pending?.signal.aborted || location.href !== href
    if (stale()) return
    locked.current = true
    setBusy(true)
    setError(null)
    try {
      if (pending) await pending.retry()
      else await (signup ? createJazzAccount : signInToJazz)(owner.signal)
      if (stale()) return
      setPending(null)
      enterWorkspace()
    } catch (cause) {
      if (stale()) {
        if (cause instanceof JazzSessionPending) cause.cancel()
        return
      }
      const next = cause instanceof JazzSessionPending && !cause.signal.aborted ? cause : null
      setPending(next)
      if (!next) setError("passkey")
      locked.current = false
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      {new URLSearchParams(location.search).has("client_id") && <p className="text-sm">Sign in to continue connecting ChatGPT.</p>}
      {readPendingJazzInvitation() && <p className="text-sm">Sign in to join the shared board.</p>}
      {error && <p role="alert" className="text-sm text-destructive">
        {error === "passkey" ? t("Passkey authentication failed. Retry.") : t("Unable to check account.")}
      </p>}
      {pending && <p role="status" className="text-sm">{t("Passkey verified. We could not check your session.")}</p>}
      <Button disabled={busy} className="w-full" onClick={() => {
        if (error === "account-retry") {
          const owner = scope.current
          if (owner) void checkAccount(owner)
        } else void submit()
      }}>
        {error === "account-retry" ? t("Check account again") : pending ? t("Check session again") : signup ? "Create account with passkey" : "Sign in with passkey"}
      </Button>
      <a className="text-sm underline" href={(signup ? "/signin" : "/signup") + location.search} onClick={leave}>
        {signup ? "Sign in" : "Create an account"}
      </a>
      <Link to="/local" className="block text-sm underline" onClick={leave}>
        {t("Back to local boards")}
      </Link>
    </div>
  )
}
