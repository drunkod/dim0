import { type MouseEvent, useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { bindPasskeyVisit, usePasskeyVisit } from "@/features/board/jazz/use-passkey-visit"
import { useCopy } from "@/i18n"
import { Button } from "@/components/ui/button"
import {jazzPasskeyReturn} from "./passkey-return"
import { continueJazzOAuth, createJazzAccount, currentJazzIdentity, JazzSessionPending, readPendingJazzInvitation, signInToJazz } from "@/features/board/jazz/jazz-auth-client"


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


/** Recheck only a provider-verified passkey; all other failures require a new explicit sign-in. */
function PasskeyCard({ signup }: { signup: boolean }) {
  const { t } = useCopy()
  const [href] = useState(() => location.href)
  const scope = useRef<AbortController | null>(null)
  const locked = useRef(false)
  const [busy, setBusy] = useState(true)
  const [pending, setPending] = useState<JazzSessionPending | null>(null)
  const [error, setError] = useState<"account" | "passkey" | null>(null)

  useEffect(() => {
    const owner = new AbortController()
    scope.current = owner
    currentJazzIdentity(owner.signal).then(identity => {
      if (owner.signal.aborted || href !== location.href) return
      if (identity) enterWorkspace()
      else setBusy(false)
    }).catch(() => {
      if (owner.signal.aborted || href !== location.href) return
      setError("account")
      setBusy(false)
    })
    return bindPasskeyVisit(owner)
  }, [href])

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
        {error === "account" ? t("Unable to check account.") : t("Passkey authentication failed. Retry.")}
      </p>}
      {pending && <p role="status" className="text-sm">{t("Passkey verified. We could not check your session.")}</p>}
      <Button disabled={busy} className="w-full" onClick={() => void submit()}>
        {pending ? t("Check session again") : signup ? "Create account with passkey" : "Sign in with passkey"}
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
