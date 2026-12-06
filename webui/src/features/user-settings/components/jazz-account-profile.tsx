import { useCopy, applyAccountLocale, clearAccountLocale, localeSessionEpoch, supportedLanguage } from "@/i18n"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { currentJazzIdentity, type JazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { offlineIdentityEvent, offlineIdentityKey } from "@/features/board/jazz/jazz-offline-identity"

type Profile = {
  display_name: string
  locale: string
  version: number
  email_required: false
  backup_passkey_enrollment_available: false
}
type DisconnectIntent = { requestId: string; expectedVersion: number }
type ConnectedGrant = {
  id: string; clientId: string; boardId: string; grantVersion: number
  createdAtMs: number; revokedAtMs: number | null
  pendingDisconnect?: DisconnectIntent | null
}
type GrantList = { grants: ConnectedGrant[]; hasMore: boolean }
type GrantRevocation = { grant_id: string; version: number; revoked_at_ms: number }
type AccountEvent = { type: string; at: number; detail: unknown }
const path = "/patchboard-private/api/account/"
/** Preserve the status and retry guidance independently of display copy. */
class AccountRequestError extends Error {
  readonly status: number
  readonly retrySameRequest: boolean

  constructor(message: string, status: number, retrySameRequest: boolean) {
    super(message)
    this.status = status
    this.retrySameRequest = retrySameRequest
  }
}
const sameIdentity=(a:JazzIdentity|null,b:JazzIdentity|null)=>!!a&&!!b&&a.id===b.id&&a.accountId===b.accountId
type ProfileSession={identity:JazzIdentity;generation:number;active:()=>boolean;verify:()=>Promise<void>}
const changedAccount=()=>new AccountRequestError("ACCOUNT_CHANGED",403,false)

async function accountFetch<T>(scope:ProfileSession, resource: string, body?: object, method: "PATCH" | "POST" = "PATCH"): Promise<T> {
  await scope.verify()
  if(!scope.active())throw changedAccount()
  // Connected-app grant operations remain in the authenticated subject layer;
  // do not introduce a Jazz account lookup in their server dispatch.
  const headers:Record<string,string>={"X-Expected-Subject-Id":scope.identity.id}
  if(!resource.startsWith("connected-apps"))headers["X-Expected-Account-Id"]=scope.identity.accountId
  if(body)headers["content-type"]="application/json"
  const response = await fetch(path + resource, {
    credentials: "same-origin",
    cache: "no-store",
    headers,
    ...(body ? {method,body:JSON.stringify(body)} : {}),
  })
  const payload = await response.json() as T & { error?: string; retry_same_request?: boolean }
  await scope.verify()
  if(!scope.active())throw changedAccount()
  if (!response.ok) throw new AccountRequestError(
    payload.error ?? "Account settings unavailable", response.status, payload.retry_same_request === true,
  )
  return payload
}
/**
 * A real session-scoped self-profile editor only in private Jazz canvas mode.
 * Not an email/password settings page. Additional passkey and recovery methods
 * stay visibly disabled until Better Auth 1.7.1 enrollment is tested.
 */
export function JazzAccountProfile() {
  const { t } = useCopy()
  const [scope,setScope]=useState<ProfileSession|null>(null)
  const [status,setStatus]=useState("Loading your passkey account…")
  useEffect(()=>{
    let alive=true,run=0,generation=0,current:ProfileSession|null=null
    const clear=()=>{
      if(current)clearAccountLocale()
      current=null
      setScope(null)
    }
    const refresh=async(invalidate=false)=>{
      const request=++run
      if(invalidate){clear();setStatus("Loading your passkey account…")}
      try{
        const identity=await currentJazzIdentity()
        if(!alive||request!==run)return
        if(!identity){clear();setStatus("Account settings unavailable");return}
        if(sameIdentity(current?.identity??null,identity))return
        clear()
        const next:ProfileSession={
          identity,generation:++generation,
          active:()=>alive&&current===next,
          verify:async()=>{
            if(!next.active())throw changedAccount()
            const actual=await currentJazzIdentity()
            if(!next.active())throw changedAccount()
            if(!sameIdentity(identity,actual)){void refresh(true);throw changedAccount()}
          },
        }
        current=next
        setScope(next)
      }catch{if(alive&&request===run){clear();setStatus("Account settings unavailable")}}
    }
    // Local partition changes are invalidation hints only. Every replacement
    // form comes from a verified online identity, never local storage.
    const invalidate=()=>void refresh(true)
    const storage=(event:StorageEvent)=>{if(event.key===offlineIdentityKey||event.key===null)invalidate()}
    const visible=()=>{if(document.visibilityState==="visible")void refresh()}
    window.addEventListener(offlineIdentityEvent,invalidate)
    window.addEventListener("storage",storage)
    window.addEventListener("focus",visible)
    document.addEventListener("visibilitychange",visible)
    const timer=window.setInterval(visible,10000)
    void refresh()
    return ()=>{
      alive=false;run++;current=null;window.clearInterval(timer)
      window.removeEventListener(offlineIdentityEvent,invalidate)
      window.removeEventListener("storage",storage)
      window.removeEventListener("focus",visible)
      document.removeEventListener("visibilitychange",visible)
    }
  },[])
  return scope?<ScopedJazzAccountProfile key={scope.generation} scope={scope}/>:<p role="status" className="text-sm text-muted-foreground">{t(status)}</p>
}

function ScopedJazzAccountProfile({scope}:{scope:ProfileSession}) {
  const { t } = useCopy()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [name, setName] = useState("")
  const [locale, setLocale] = useState("")
  const [events, setEvents] = useState<AccountEvent[]>([])
  const [connected, setConnected] = useState<GrantList | null>(null)
  const [connectedState, setConnectedState] = useState<"loading" | "ready" | "unavailable">("loading")
  const [status, setStatus] = useState("Loading your passkey account…")
  const [busy, setBusy] = useState(false)
  const disconnectIntents = useRef(new Map<string, DisconnectIntent>())
  useEffect(() => {
    let mounted = true
    const epoch=localeSessionEpoch()
    void Promise.all([
      accountFetch<Profile>(scope, "profile"),
      accountFetch<{ events: AccountEvent[] }>(scope, "activity"),
    ]).then(([p, activity]) => {
      if (!mounted||!scope.active()) return
      setProfile(p)
      setName(p.display_name)
      setLocale(p.locale)
      applyAccountLocale(p.locale,p.version,epoch)
      setEvents(activity.events)
      setStatus("")
    }).catch(error => {
      if (mounted&&scope.active()) setStatus(error instanceof Error ? error.message : "Profile unavailable")
    })
    void accountFetch<GrantList>(scope, "connected-apps").then(grants => {
      if (!mounted||!scope.active()) return
      setConnected(grants)
      setConnectedState("ready")
    }).catch(() => {
      if (mounted&&scope.active()) setConnectedState("unavailable")
    })
    return () => { mounted = false }
  }, [scope])
  async function saveName() {
    if (!scope.active() || !profile || busy) return
    setBusy(true)
    setStatus("")
    try {
      const updated = await accountFetch<{ display_name: string }>(scope, "profile", { display_name: name })
      if(!scope.active())return
      setProfile({ ...profile, display_name: updated.display_name })
      setName(updated.display_name)
      setStatus("Display name saved.")
    } catch (error) {
      if(!scope.active())return
      setStatus(error instanceof Error ? error.message : "Name could not be saved")
    } finally { if(scope.active())setBusy(false) }
  }
  async function saveLocale() {
    if (!scope.active() || !profile || busy) return
    setBusy(true)
    setStatus("")
    try {
      const epoch = localeSessionEpoch()
      const updated = await accountFetch<{ locale: string; version: number }>(scope, "preferences", {
        locale, expected_version: profile.version, request_id: crypto.randomUUID(),
      })
      if(!scope.active())return
      setProfile({ ...profile, locale: updated.locale, version: updated.version })
      setLocale(updated.locale)
      applyAccountLocale(updated.locale, updated.version, epoch)
      const activity = await accountFetch<{ events: AccountEvent[] }>(scope, "activity")
      if(!scope.active())return
      setEvents(activity.events)
      setStatus("Locale preference saved.")
    } catch (error) {
      if(!scope.active())return
      setStatus(error instanceof Error ? error.message : "Preference could not be saved; reload to see current version")
    } finally { if(scope.active())setBusy(false) }
  }
  /** Refresh optional grant metadata without changing the confirmed mutation status. */
  async function refreshConnectedApps() {
    if (!scope.active()||busy) return
    setBusy(true)
    try {
      const list=await accountFetch<GrantList>(scope, "connected-apps")
      if(!scope.active())return
      setConnected(list)
      setConnectedState("ready")
    } catch {
      if(scope.active())setConnectedState("unavailable")
    } finally { if(scope.active())setBusy(false) }
  }

  /** Revoke exactly one grant, and distinguish confirmation from a list refresh. */
  async function disconnectGrant(grant: ConnectedGrant) {
    if (!scope.active()||busy || connectedState !== "ready" || grant.revokedAtMs !== null) return
    const pending = grant.pendingDisconnect ?? disconnectIntents.current.get(grant.id)
    if (!pending && !window.confirm(t("Disconnect this client's board access? New MCP writes will be blocked. Disconnection is confirmed only after earlier writes have resolved."))) return
    const intent = pending ?? { requestId: crypto.randomUUID(), expectedVersion: grant.grantVersion }
    disconnectIntents.current.set(grant.id, intent)
    setBusy(true)
    setStatus("")
    try {
      const receipt = await accountFetch<GrantRevocation>(scope, "connected-apps/revoke", {
        grant_id: grant.id, client_id: grant.clientId,
        expected_version: intent.expectedVersion, request_id: intent.requestId,
      }, "POST")
      if(!scope.active())return
      if (receipt.grant_id !== grant.id || !Number.isSafeInteger(receipt.version) ||
          receipt.version < intent.expectedVersion + 1 || !Number.isFinite(receipt.revoked_at_ms)) {
        throw new Error("Revocation could not be confirmed; refresh before retrying.")
      }
      disconnectIntents.current.delete(grant.id)
      setConnected(current => current && ({
        ...current,
        grants: current.grants.map(item => item.id === grant.id ? {
          ...item, grantVersion: receipt.version, revokedAtMs: receipt.revoked_at_ms, pendingDisconnect: null,
        } : item),
      }))
      try {
        const list=await accountFetch<GrantList>(scope, "connected-apps")
        if(!scope.active())return
        setConnected(list)
        setConnectedState("ready")
        setStatus("Connected app grant revoked. Browser sessions and other clients are unaffected.")
      } catch {
        if(!scope.active())return
        setConnectedState("unavailable")
        setStatus("Connected app grant revoked. Grant list temporarily unavailable; refresh to verify current state.")
      }
    } catch (error) {
      if(!scope.active())return
      if (error instanceof AccountRequestError && !error.retrySameRequest &&
          error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        disconnectIntents.current.delete(grant.id)
        setConnected(current => current && ({
          ...current, grants: current.grants.map(item => item.id === grant.id ? { ...item, pendingDisconnect: null } : item),
        }))
        setStatus(error.message)
      } else if (error instanceof AccountRequestError && error.retrySameRequest) {
        setConnected(current => current && ({
          ...current, grants: current.grants.map(item => item.id === grant.id ? { ...item, pendingDisconnect: intent } : item),
        }))
        setStatus("Disconnect is waiting for an earlier write to finish. Retry disconnect to check again.")
      } else {
        setStatus("Disconnection could not be confirmed. Retry disconnect to check the same request.")
      }
    } finally { if(scope.active())setBusy(false) }
  }

  if (!profile) return <p role="status" className="text-sm text-muted-foreground">{t(status)}</p>
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{t("Your account signs in with a passkey. An email address is not required.")}</p>
        <label htmlFor="jazz-profile-name" className="text-sm font-medium">{t("Display name")}</label>
        <Input id="jazz-profile-name" value={name} maxLength={80} onChange={event => setName(event.target.value)} />
        <Button type="button" disabled={busy || name.trim() === profile.display_name} onClick={() => void saveName()}>
          {t("Save display name")}
        </Button>
      </div>
      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="jazz-ui-language">{t("Interface language")}</label>
        <select id="jazz-ui-language" className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={supportedLanguage(locale) ?? ""} onChange={event => setLocale(event.target.value === "ru" ? "ru-RU" : event.target.value === "en" ? "en" : locale)}>
          <option value="en">{t("English")}</option><option value="ru">{t("Russian")}</option><option value="" disabled>{t("Other language code")}</option>
        </select>
        <label htmlFor="jazz-profile-locale" className="text-sm font-medium">{t("Preferred locale (BCP 47)")}</label>
        <Input id="jazz-profile-locale" value={locale} maxLength={35} onChange={event => setLocale(event.target.value)} />
        <p className="text-xs text-muted-foreground">{t("English and Russian are available for the interface. Other language codes use English.")}</p>
        <Button type="button" disabled={busy || locale === profile.locale} onClick={() => void saveLocale()}>
          {t("Save locale preference")}
        </Button>
      </div>
      <div className="space-y-2 border-t pt-4">
        <h3 className="font-semibold">{t("Passkey recovery readiness")}</h3>
        <p className="text-sm text-muted-foreground">
          {t("Enrolling another passkey is recommended, but this account-management feature is not available yet. If every previously trusted passkey is lost, recovery is unavailable. No email reset is provided.")}
        </p>
        <Button type="button" variant="secondary" disabled aria-disabled="true">{t("Add backup passkey — unavailable")}</Button>
      </div>
      <div className="space-y-2 border-t pt-4">
        <h3 className="font-semibold">{t("Connected OAuth / MCP apps")}</h3>
        <p className="text-xs text-muted-foreground">
          {t("These are individual board grants for your account. Disconnecting one client does not sign you out or revoke other clients. Client IDs are shown because an app display name has not been verified.")}
        </p>
        {connectedState === "loading" ? <p className="text-sm text-muted-foreground">{t("Loading connected apps…")}</p> :
          connectedState === "unavailable" ? <p className="text-sm text-muted-foreground">{t("Connected apps unavailable; refresh to retry.")}</p> :
          !connected?.grants.length ? <p className="text-sm text-muted-foreground">{t("No recorded board grants.")}</p> : (
            <ul className="space-y-2">
              {connected.grants.map(grant => (
                <li key={grant.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-xs">
                  <div className="min-w-0">
                    <p className="break-all font-medium">{t("Client")} {grant.clientId}</p>
                    <p className="text-muted-foreground">{t("Board")} {grant.boardId.slice(0, 12)} · {grant.revokedAtMs !== null ? t("Revoked") : grant.pendingDisconnect ? t("Disconnect pending") : disconnectIntents.current.has(grant.id) ? t("Disconnect unconfirmed") : t("Active")}</p>
                  </div>
                  <Button size="sm" variant="outline" type="button"
                    disabled={busy || grant.revokedAtMs !== null}
                    onClick={() => void disconnectGrant(grant)}>
                    {grant.revokedAtMs !== null ? t("Disconnected") : grant.pendingDisconnect || disconnectIntents.current.has(grant.id) ? t("Retry disconnect") : t("Disconnect")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        {connectedState === "ready" && connected?.hasMore && <p className="text-xs text-muted-foreground">{t("Only the newest 100 grant records are shown.")}</p>}
        <Button type="button" variant="outline" size="sm" disabled={busy || connectedState === "loading"}
          onClick={() => void refreshConnectedApps()}>{t("Refresh connected apps")}</Button>
      </div>
      <div className="space-y-2 border-t pt-4">
        <h3 className="font-semibold">{t("Account activity")}</h3>
        {events.length === 0 ? <p className="text-sm text-muted-foreground">{t("No recorded account-preference changes yet.")}</p> :
          <ul className="space-y-1 text-sm text-muted-foreground">
            {events.map(event =>
              <li key={event.type + ":" + event.at}>
                {event.type === "account.locale.changed" ? t("Locale preference changed") : t("Account preference changed")}
                {" · "}{new Date(event.at).toLocaleString(supportedLanguage(profile.locale) ?? "en")}
              </li>)}
          </ul>}
        <p className="text-xs text-muted-foreground">{t("These are saved in-app records, not email or external security notifications.")}</p>
      </div>
      {status && <p role="status" className="text-sm">{t(status)}</p>}
    </div>
  )
}
