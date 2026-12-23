import { createJazzBoardPageFirst, JazzCanvasApiError, type JazzBoardPageFirstCreateCapability, type JazzBoardPageFirstCreateResult } from "../jazz/jazz-canvas-api"
import { firstPageSaveCanSubmit, type FirstPageSave } from "./first-save-reconciliation"

export type BoardFirstCreateCapabilityState =
  | { kind: "explicitly-off" }
  | { kind: "unknown" }
  | { kind: "confirmed"; value: JazzBoardPageFirstCreateCapability }

export class FirstPageSaveOutcomeUnknown extends Error {
  constructor() { super("First Page Save requires a verified Board read") }
}
type Scope = Readonly<{ accountId: string; boardId: string; rootId: string | null }>
type SaveOptions = Readonly<{
  scope: Scope
  id: string
  markdown: string
  prior: FirstPageSave | null
  read: () => FirstPageSave | null
  retain: (attempt: FirstPageSave | null) => void
  legacy: () => Promise<unknown>
  capability?: BoardFirstCreateCapabilityState
  beforeDispatch: () => string
  requestId: () => string
}>
function assertNever(value: never): never { throw new Error(`Unexpected first-create result: ${value}`) }

/** A receipt proves a historical commit only. Keep the attempt until the
 * ordinary authenticated Board read establishes the current configuration. */
export async function saveFirstPageWithReceipt(options: SaveOptions): Promise<void> {
  const { scope, id, markdown, prior, read, retain, legacy, beforeDispatch } = options
  if (read() !== prior || !firstPageSaveCanSubmit(prior, id, markdown))
    throw new Error("The original first-save attempt must be verified before retry")
  const capability = options.capability ?? { kind: "unknown" as const }
  if (capability.kind === "unknown") throw new Error("Page creation capability is not confirmed. Your input is still in the form.")
  if (prior?.channel === "receipt" && capability.kind !== "confirmed")
    throw new Error("Page creation capability is unavailable. Your input is still in the form.")
  if (prior?.channel === "legacy" && capability.kind !== "explicitly-off")
    throw new Error("The original first-save operation is unavailable. Your input is still in the form.")
  const pending: FirstPageSave = {
    ...prior, id, markdown, state: "pending",
    requestId: prior?.requestId ?? options.requestId(),
    channel: capability.kind === "confirmed" ? "receipt" : "legacy",
  }
  retain(pending)
  try {
    if (beforeDispatch() !== markdown) throw new Error("The first-save input changed before dispatch")
    if (read() !== pending) throw new Error("The active first-save scope changed")
  } catch (error) {
    if (read() === pending) retain(prior)
    throw error
  }
  if (capability.kind === "explicitly-off") {
    try {
      await legacy()
      if (read() === pending) retain(null)
      return
    } catch (error) {
      if (error instanceof JazzCanvasApiError && error.status === 409) {
        if (read() === pending) retain(prior ? { ...pending, state: "conflict" } : null)
        throw error
      }
      const unknown = prior !== null || !(error instanceof JazzCanvasApiError) || error.status >= 500
      if (read() === pending) retain(unknown ? { ...pending, state: "unknown" } : null)
      if (unknown) throw new FirstPageSaveOutcomeUnknown()
      throw error
    }
  }
  let result: JazzBoardPageFirstCreateResult
  try {
    result = await createJazzBoardPageFirst(scope.boardId, {
      layer_id: scope.rootId, markdown, request_id: pending.requestId!,
    }, scope.accountId, capability.value)
  } catch {
    if (read() === pending) retain({ ...pending, state: "unknown" })
    throw new FirstPageSaveOutcomeUnknown()
  }
  const kind = result.kind
  switch (kind) {
    case "committed":
      // A receipt for any other deterministic Note is not evidence for this attempt.
      if (result.receipt.pageId !== id) {
        if (read() === pending) retain({ ...pending, state: "unknown" })
        throw new FirstPageSaveOutcomeUnknown()
      }
      if (read() === pending) retain({ ...pending, receipt: result.receipt, state: "unknown" })
      throw new FirstPageSaveOutcomeUnknown()
    case "outcome_unknown":
      if (read() === pending) retain({ ...pending, state: "unknown" })
      throw new FirstPageSaveOutcomeUnknown()
    case "conflict":
      if (read() === pending) retain({ ...pending, state: "conflict" })
      throw new Error("The configuration changed in another window. Your input was not submitted again.")
    case "invalid":
      if (read() === pending) retain(prior)
      throw new Error("Check the selected notes, fields and frame.")
    case "unavailable":
      if (read() === pending) retain(prior)
      throw new Error("Page creation is unavailable. Your input is still in the form.")
    default:
      return assertNever(kind)
  }
}
