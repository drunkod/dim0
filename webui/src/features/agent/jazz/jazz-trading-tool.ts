import { z } from "zod"
import { defineTool } from "../engine/types"
import type { ReasoningStep } from "../types/stream"

export const jazzTradingSymbolSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9.^=-]{1,24}$/)
const descriptorSchema = z.object({ type: z.literal("display_stock_widget"), symbol: jazzTradingSymbolSchema }).strict()

/** Produce a native chat attachment, not a quote or a Jazz board mutation. */
export const makeJazzTradingTool = () => defineTool({
  name: "display_stock_widget",
  description: "Attach an interactive trading chart for a requested ticker. This tool does not return quotes or current market prices. Use one call per requested ticker.",
  parameters: z.object({symbol:jazzTradingSymbolSchema}),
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
