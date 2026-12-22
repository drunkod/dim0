import { validScheduleSupplement } from "../view-data/schedule-supplement-field.ts"

type Change = { kind: "unchanged" } | { kind: "invalid" } | { kind: "set"; value: string | null }
export function scheduleSupplementChange(previous: string | undefined, input: string, remove: boolean): Change {
  if (remove) return previous === undefined ? { kind: "unchanged" } : { kind: "set", value: null }
  if (input === (previous ?? "")) return { kind: "unchanged" }
  return validScheduleSupplement(input) ? { kind: "set", value: input } : { kind: "invalid" }
}

/** The transport must not rewrite unmodified Markdown, even when it is legacy or long. */
export function scheduleFieldPatch(fullConfirmedMarkdown: string, submittedMarkdown: string, value: string | null) {
  return { schedule_optional_description: value,
    ...(submittedMarkdown === fullConfirmedMarkdown ? {} : { content_markdown: submittedMarkdown }) }
}
