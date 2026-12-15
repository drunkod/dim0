import { useId } from "react"
import { useCopy } from "@/i18n"
import { useDeviceNetworkOnline } from "../engine/services/use-device-network"


/** Exposing Fetch to the assistant is not standing consent to load pages. */
export function JazzFetchSetting({ available, enabled, disabled, onChange }: {
  available: boolean
  enabled: boolean
  disabled?: boolean
  onChange: (enabled: boolean) => void
}) {
  const { t } = useCopy()
  const online = useDeviceNetworkOnline()
  const hint = useId()
  const checked = available && enabled

  return <div className="grid gap-1">
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} aria-describedby={hint}
        disabled={disabled || !available || (!online && !checked)}
        onChange={event => onChange(event.target.checked)} />
      {t("Enable URL fetch")}
    </label>
    <p id={hint} className="text-xs text-muted-foreground">
      {!online ? t("URL fetch is unavailable offline.")
        : !available ? t("URL fetch is unavailable.")
          : t("You can approve one fetch or all fetches for this request. Link previews need separate approval.")}
    </p>
  </div>
}
