import { useState, useSyncExternalStore } from "react"
import { useCopy } from "@/i18n"
import { useDeviceNetworkOnline } from "../engine/services/use-device-network"
import { hasJazzSearchTrust, setJazzSearchTrust } from "./jazz-search-trust"


const changed = "sashai-search-trust-changed"
const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify)
  window.addEventListener(changed, notify)
  return () => {
    window.removeEventListener("storage", notify)
    window.removeEventListener(changed, notify)
  }
}


/** Opt in to search only. A changed provider needs fresh permission. */
export function JazzSearchTrustSetting({ accountKey, engine, admitted }: {
  accountKey: string
  engine: string | null
  admitted: readonly string[]
}) {
  const { t } = useCopy()
  const online = useDeviceNetworkOnline()
  const available = !!engine && (engine === "parallel" || admitted.includes(engine))
  const [failed, setFailed] = useState(false)
  const checked = useSyncExternalStore(subscribe, () => hasJazzSearchTrust(accountKey, engine), () => false)
  return <>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} disabled={!checked && (!online || !available)}
        onChange={event => {
          setFailed(!setJazzSearchTrust(accountKey, engine, event.target.checked, admitted))
          window.dispatchEvent(new Event(changed))
        }} />
      {t("Always allow web search")}
    </label>
    <p className="text-xs text-muted-foreground">{t("Skip search prompts for this provider in this account on this device. Opening links and previews still requires confirmation.")}</p>
    {failed && <p role="alert">{t("Could not save search permission on this device. Check browser storage and try again.")}</p>}
  </>
}
