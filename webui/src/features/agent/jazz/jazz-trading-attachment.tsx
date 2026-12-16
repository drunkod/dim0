import { useState } from "react"
import { useCopy } from "@/i18n"
import TradingCard from "@/features/widgets/components/trading-card"
import type { ReasoningStep } from "../types/stream"
import type { JazzChatScope } from "./jazz-chat-history"
import { getJazzTradingSymbols } from "./jazz-trading-tool"


type AttachmentProps = {
  scope: Pick<JazzChatScope, "subjectId" | "accountId"> | null
  steps?: readonly ReasoningStep[]
}


/** Replacing the verified account also revokes the previous user's click. */
export function JazzTradingAttachment({ scope, steps }: AttachmentProps) {
  if (!scope?.subjectId.trim() || !scope.accountId.trim()) return null
  const symbols = getJazzTradingSymbols(steps)
  if (!symbols.length) return null

  const scopeKey = JSON.stringify([scope.subjectId, scope.accountId])
  return <ScopedAttachment key={scopeKey} scopeKey={scopeKey} symbols={symbols} />
}


/** Restoring a saved chat must not start a provider lookup without an explicit click. */
function ScopedAttachment({ scopeKey, symbols }: { scopeKey: string; symbols: string[] }) {
  const { t } = useCopy()
  const [open, setOpen] = useState(false)

  return <section aria-label={t("Trading attachment")} className="space-y-2 rounded-lg border p-3">
    <button type="button" aria-expanded={open} className="text-sm font-medium hover:underline" onClick={()=>setOpen(!open)}>
      {t("Trading attachment")} · {symbols.join(", ")}
    </button>
    {open && <TradingCard jazzScopeKey={scopeKey} symbols={symbols} initialRange="1d" />}
  </section>
}
