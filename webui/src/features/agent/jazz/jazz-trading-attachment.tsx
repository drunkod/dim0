import { useState } from "react"
import { z } from "zod"
import { useCopy } from "@/i18n"
import TradingCard from "@/features/widgets/components/trading-card"
import { defineTool } from "../engine/types"
import type { ReasoningStep } from "../types/stream"

const symbolSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9.^=-]{1,24}$/)
const descriptorSchema = z.object({ type: z.literal("display_stock_widget"), symbol: symbolSchema }).strict()

/** Produce a native chat attachment, not a quote or a Jazz board mutation. */
export const makeJazzTradingTool = () => defineTool({
  name: "display_stock_widget",
  description: "Attach an interactive trading chart for a requested ticker. This tool does not return quotes or current market prices. Use one call per requested ticker.",
  parameters: z.object({symbol:symbolSchema}),
  run: async ({symbol}) => ({type:"display_stock_widget" as const,symbol}),
})

/** Persisted Jazz tool outputs are JSON strings, unlike legacy typed tool steps. */
export function getJazzTradingSymbols(steps: readonly ReasoningStep[] = []): string[] {
  const symbols = new Set<string>()
  for (const step of steps) {
    if (step.type !== "tool_call" || step.name !== "display_stock_widget" || step.state !== "completed") continue
    let value: unknown = step.output
    if (typeof value === "string") {
      try { value = JSON.parse(value) } catch { continue }
    }
    const result = descriptorSchema.safeParse(value)
    if (result.success) symbols.add(result.data.symbol)
    if (symbols.size >= 10) break
  }
  return [...symbols]
}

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
