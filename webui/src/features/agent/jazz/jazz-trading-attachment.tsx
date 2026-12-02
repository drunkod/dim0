import { useState } from "react"
import { useCopy } from "@/i18n"
import TradingCard from "@/features/widgets/components/trading-card"
import type { ReasoningStep } from "../types/stream"
import { getJazzTradingSymbols } from "./jazz-trading-tool"

/** Opening the attachment is the user's explicit request for market data.
 * Reloading a saved chat does not cause a provider lookup. */
export function JazzTradingAttachment({steps}:{steps?: readonly ReasoningStep[]}) {
  const { t } = useCopy()
  const [open,setOpen] = useState(false)
  const symbols = getJazzTradingSymbols(steps)
  if (!symbols.length) return null
  return <section aria-label={t("Trading attachment")} className="space-y-2 rounded-lg border p-3">
    <button type="button" aria-expanded={open} className="text-sm font-medium hover:underline" onClick={()=>setOpen(!open)}>
      {t("Trading attachment")} · {symbols.join(", ")}
    </button>
    {open && <TradingCard symbols={symbols} initialRange="1d" />}
  </section>
}
