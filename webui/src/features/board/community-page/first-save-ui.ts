import { JazzCanvasApiError } from "../jazz/jazz-canvas-api"
import { firstPageSaveCanSubmit, type FirstPageSave } from "./first-save-reconciliation"

export type BoardFirstCreateScope = Readonly<{
  accountId: string
  boardId: string
  rootId: string | null
}>

export type BoardFirstCreateCommand = Readonly<{
  boardId: string
  rootId: string | null
  markdown: string
  requestId: string
}>

export type BoardFirstCreateReceipt = Readonly<{
  kind: "historical_commit"
  receiptId: string
  pageId: string
  bornLifetimeId: string
  replayed: boolean
}>

/** An injected, account-bound client for the existing Board first-create entry.
 * Its availability check must be confirmed by the ordinary authenticated server.
 * The stock UI supplies no client: this is not a new HTTP implementation or route. */
export type BoardFirstCreateClient = Readonly<{
  isAvailable: (scope: BoardFirstCreateScope) => Promise<boolean>
  create: (scope: BoardFirstCreateScope, command: BoardFirstCreateCommand) => Promise<BoardFirstCreateReceipt>
}>

export class FirstPageSaveOutcomeUnknown extends Error {
  constructor() {
    super("First Page Save outcome is unknown")
  }
}

type SaveOptions = Readonly<{
  scope: BoardFirstCreateScope
  id: string
  markdown: string
  prior: FirstPageSave | null
  read: () => FirstPageSave | null
  retain: (attempt: FirstPageSave | null) => void
  legacy: () => Promise<unknown>
  client?: BoardFirstCreateClient
  beforeDispatch: () => void
  requestId: () => string
}>

/** Keep the original command and latch across an uncertain commit. An availability
 * probe is read-only; once a receipt write is attempted there is no legacy fallback. */
export async function saveFirstPageWithReceipt(options: SaveOptions): Promise<void> {
  const { scope, id, markdown, prior, read, retain, legacy, client, beforeDispatch } = options
  if (read() !== prior || !firstPageSaveCanSubmit(prior, id, markdown))
    throw new Error("The original first-save attempt must be verified before retry")

  const pending: FirstPageSave = {
    ...prior, id, markdown, state: "pending",
    requestId: prior?.requestId ?? options.requestId(),
  }
  retain(pending)

  let channel: "legacy" | "receipt"
  try {
    if (prior?.channel === "receipt") {
      if (!client || !await client.isAvailable(scope))
        throw new Error("The receipt-aware Board first-create operation is unavailable")
      channel = "receipt"
    } else if (prior?.channel === "legacy") {
      channel = "legacy"
    } else {
      channel = client && await client.isAvailable(scope) ? "receipt" : "legacy"
    }
    if (read() !== pending) throw new Error("The active first-save scope changed")
    beforeDispatch()
    if (read() !== pending) throw new Error("The active first-save scope changed")
  } catch (error) {
    // Nothing was dispatched. Preserve an earlier verified retry, if any.
    if (read() === pending) retain(prior)
    throw error
  }

  const submitted: FirstPageSave = { ...pending, channel }
  retain(submitted)
  try {
    if (channel === "receipt") {
      const result = await client!.create(scope, {
        boardId: scope.boardId, rootId: scope.rootId, markdown,
        requestId: submitted.requestId!,
      })
      // A malformed or unrelated response is not evidence of this write.
      if (result.kind !== "historical_commit" || result.pageId !== id ||
          !result.receiptId || !result.bornLifetimeId ||
          typeof result.replayed !== "boolean")
        throw new FirstPageSaveOutcomeUnknown()
    } else {
      await legacy()
    }
    if (read() === submitted) retain(null)
  } catch (error) {
    const unknown = channel === "receipt" || prior !== null ||
      !(error instanceof JazzCanvasApiError) || error.status >= 500
    if (read() === submitted) retain(unknown ? { ...submitted, state: "unknown" } : null)
    if (unknown) throw new FirstPageSaveOutcomeUnknown()
    throw error
  }
}
