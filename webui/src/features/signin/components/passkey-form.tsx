import { useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { useCopy } from "@/i18n"
import { Button } from "@/components/ui/button"
import { continueJazzOAuth, createJazzAccount, currentJazzIdentity, readPendingJazzInvitation, signInToJazz } from "@/features/board/jazz/jazz-auth-client"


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
  const destination = new URLSearchParams(location.search).get("next")
  const allowedDestination = (path: string) => path.startsWith("/boards/") || path === "/chats" || path.startsWith("/chats/")
  if (destination?.startsWith("/") && !destination.startsWith("//")) {
    const target = new URL(destination, location.origin)
    if (target.origin === location.origin && allowedDestination(target.pathname)) {
      location.replace(target.href)
      return
    }
  }
  location.replace("/boards")
}


/** Use the passkey provider inside Dim0's existing sign-in and registration cards. */
export function PasskeyForm({ mode }: { mode: "signin" | "signup" }) {
  const { t } = useCopy()
  const leaving = useRef(false)
  const mounted = useRef(false)
  const signup = mode === "signup"
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    mounted.current = true
    currentJazzIdentity().then(identity => {
      if (active && !leaving.current && identity) enterWorkspace()
    }).catch(cause => {
      if (active) setError(String(cause))
    }).finally(() => { if (active) setBusy(false) })
    return () => { active = false; mounted.current = false }
  }, [])

  async function submit() {
    setBusy(true)
    setError("")
    try {
      await (signup ? createJazzAccount() : signInToJazz())
      if (mounted.current && !leaving.current) enterWorkspace()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Passkey request failed")
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      {new URLSearchParams(location.search).has("client_id") && <p className="text-sm">Sign in to continue connecting ChatGPT.</p>}
      {readPendingJazzInvitation() && <p className="text-sm">Sign in to join the shared board.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button disabled={busy} className="w-full" onClick={() => void submit()}>
        {signup ? "Create account with passkey" : "Sign in with passkey"}
      </Button>
      <a className="text-sm underline" href={(signup ? "/signin" : "/signup") + location.search}>
        {signup ? "Sign in" : "Create an account"}
      </a>
      <Link to="/local" className="block text-sm underline" onClick={() => { leaving.current = true }}>
        {t("Back to local boards")}
      </Link>
    </div>
  )
}
