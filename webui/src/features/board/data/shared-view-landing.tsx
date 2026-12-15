import { useCopy, refreshAccountLocale } from "@/i18n"
import { useEffect, useRef, useState } from "react"
import { bindPasskeyVisit, usePasskeyVisit } from "../jazz/use-passkey-visit"
import { Button } from "@/components/ui/button"
import { currentJazzIdentity, createJazzAccount, JazzSessionPending, signInToJazz } from "../jazz/jazz-auth-client"
import { nativeSavedViewsEnabled, readRecipient } from "./saved-view-api"
import { SavedViewGrid } from "./saved-view-grid"


/** Separate route, no board fetch or invitation redemption. Keep the bearer
 * in the fragment, including through the existing native passkey operations. */
export function SharedViewLanding() {
  const { t } = useCopy()
  const { href, key } = usePasskeyVisit()
  if (!nativeSavedViewsEnabled) return <main className="p-8"><h1>{t("Saved view unavailable")}</h1></main>
  return <Landing key={key} href={href} />
}


/** Each link owns its identity checks. Only the authenticated branch mounts the grid. */
function Landing({ href }: { href: string }) {
  const { t } = useCopy()
  const [recipient] = useState(() => readRecipient(href))
  const [state, setState] = useState<"checking" | "signed-out" | "ready" | "error" | "failed" | JazzSessionPending>("checking")
  const [busy, setBusy] = useState(false)
  const lifetime = useRef<AbortController | null>(null)
  const running = useRef(false)

  useEffect(() => {
    if (!recipient) return
    const controller = new AbortController()
    lifetime.current = controller
    const { signal } = controller
    void currentJazzIdentity(signal).then(identity => {
      if (!signal.aborted) setState(identity ? "ready" : "signed-out")
    }).catch(() => {
      if (!signal.aborted) setState("error")
    })
    return bindPasskeyVisit(controller)
  }, [recipient])

  useEffect(() => {
    if (!(state instanceof JazzSessionPending)) return
    const invalidate = () => {
      if (!lifetime.current?.signal.aborted) setState(current => current === state ? "signed-out" : current)
    }
    if (state.signal.aborted) invalidate()
    else state.signal.addEventListener("abort", invalidate)
    return () => state.signal.removeEventListener("abort", invalidate)
  }, [state])

  /** A verified passkey can only resume its own session read, never another ceremony. */
  async function authenticate(action: typeof signInToJazz | JazzSessionPending) {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || running.current) return
    running.current = true
    setBusy(true)
    try {
      if (action instanceof JazzSessionPending) {
        await action.retry()
        if (action.signal.aborted) return
      } else {
        await action(signal)
      }
      if (signal.aborted) return
      setState("ready")
      void refreshAccountLocale(signal)
    } catch (cause) {
      if (signal.aborted) return
      if (cause instanceof JazzSessionPending && !cause.signal.aborted) setState(cause)
      else setState(action instanceof JazzSessionPending ? "signed-out" : "failed")
    } finally {
      running.current = false
      if (!signal.aborted) setBusy(false)
    }
  }

  return <main className="mx-auto h-full max-w-xl overflow-y-auto p-6">
    <div className="space-y-5 rounded-xl border bg-card p-5 shadow-sm">
      <h1 className="text-2xl font-semibold">{t("Shared saved view")}</h1>
      <p className="text-sm text-muted-foreground">{t("Read-only · This link does not join the board.")}</p>
      {!recipient ? <p role="alert">{t("Saved view link is invalid.")}</p> :
        state === "checking" ? <p role="status">{t("Checking account…")}</p> :
        state === "error" ? <><p role="alert">{t("Unable to check account.")}</p><Button onClick={() => location.reload()}>{t("Retry")}</Button></> :
        state === "ready" ? <SavedViewGrid view={recipient} /> :
        state instanceof JazzSessionPending ? <div className="space-y-3">
          <p role="status">{t(busy ? "Checking account…" : "Passkey verified. We could not check your session.")}</p>
          <Button disabled={busy} onClick={() => void authenticate(state)}>{t("Check session again")}</Button>
        </div> : <div className="space-y-3">
          <p>{t("Sign in to read this view.")}</p>
          <Button disabled={busy} onClick={() => void authenticate(signInToJazz)}>{t("Sign in with passkey")}</Button>
          <Button disabled={busy} variant="outline" onClick={() => void authenticate(createJazzAccount)}>{t("Create account with passkey")}</Button>
          {state === "failed" && !busy && <p role="alert">{t("Passkey authentication failed. Retry.")}</p>}
        </div>}
    </div>
  </main>
}
