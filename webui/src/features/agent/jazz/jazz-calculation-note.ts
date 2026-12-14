import type { ToolCallStep } from "../types/stream"


/** Project one completed scalar result into inert Markdown, never the private trace. */
export function jazzCalculationNote(step: ToolCallStep, title: string): string | null {
  if (step.type !== "tool_call" || step.name !== "code_interpreter" || step.state !== "completed" ||
      typeof step.output !== "string" || step.output.length > 16_000) return null

  let result: unknown
  try { result = JSON.parse(step.output) } catch { return null }
  if (!result || typeof result !== "object" || Object.keys(result).length !== 3 ||
      !("ok" in result) || result.ok !== true || !("stderr" in result) || typeof result.stderr !== "string" ||
      !("stdout" in result) || typeof result.stdout !== "string" || result.stdout.length > 128) return null

  // Preserve the actual digits (including large integers), not a JS Number approximation.
  const value = result.stdout.trim()
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return null
  return title + "\n\n`" + value + "`"
}
