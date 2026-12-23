import { describe, expect, it, vi } from "vitest"
import { JazzCanvasApiError, createJazzBoardPageFirst, type JazzBoardPageFirstCreateResult } from "../jazz/jazz-canvas-api"
import { saveFirstPageWithReceipt, FirstPageSaveOutcomeUnknown } from "./first-save-ui"
import type { FirstPageSave } from "./first-save-reconciliation"

vi.mock("../jazz/jazz-canvas-api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../jazz/jazz-canvas-api")>(),
  createJazzBoardPageFirst: vi.fn(),
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

const scope = { accountId: "11111111-1111-4111-8111-111111111111", boardId: "22222222-2222-4222-8222-222222222222", rootId: null }
const oldPageId = "33333333-3333-4333-8333-333333333333"
const capability = { kind: "confirmed" as const, value: {
  enabled: true as const, accountId: scope.accountId, boardId: scope.boardId, layerId: scope.rootId,
} }
const replacement: FirstPageSave = {
  id: "new-page", markdown: "new draft", state: "pending", requestId: "new-request", channel: "legacy",
}

function attempt(legacy: () => Promise<unknown>, confirmed = false) {
  let active: FirstPageSave | null = null
  const retain = vi.fn((value: FirstPageSave | null) => { active = value })
  const task = saveFirstPageWithReceipt({
    scope, id: oldPageId, markdown: "old draft", prior: null,
    read: () => active, retain, legacy,
    capability: confirmed ? capability : { kind: "explicitly-off" },
    requestId: () => "old-request", beforeDispatch: () => "old draft",
  })
  return { task, retain, replace: (value: FirstPageSave | null) => { active = value }, read: () => active }
}

describe("delayed first-save responses after attempt replacement", () => {
  it.each(["success", "network failure", "conflict"] as const)(
    "does not overwrite a replacement when the old legacy response is %s",
    async (outcome) => {
      const delayed = deferred<unknown>()
      const legacy = vi.fn(() => delayed.promise)
      const current = attempt(legacy)
      const oldPending = current.read()
      expect(oldPending?.state).toBe("pending")
      current.replace(replacement)
      const handled = current.task.catch(error => error)
      if (outcome === "success") delayed.resolve(undefined)
      else if (outcome === "conflict") delayed.reject(new JazzCanvasApiError(409, "write"))
      else delayed.reject(new Error("network"))
      const result = await handled
      if (outcome === "success") expect(result).toBeUndefined()
      else if (outcome === "conflict") expect(result).toBeInstanceOf(JazzCanvasApiError)
      else expect(result).toBeInstanceOf(FirstPageSaveOutcomeUnknown)
      expect(current.read()).toBe(replacement)
      expect(current.retain).toHaveBeenCalledTimes(1)
      expect(legacy).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    { kind: "committed", receipt: { kind: "historical_commit", receiptId: "receipt", pageId: oldPageId, bornLifetimeId: "44444444-4444-4444-8444-444444444444", replayed: false } },
    { kind: "outcome_unknown", readBeforeRetry: true },
    { kind: "conflict" },
    { kind: "invalid" },
    { kind: "unavailable" },
  ] satisfies JazzBoardPageFirstCreateResult[])(
    "does not overwrite a replacement on a delayed receipt result: $kind",
    async (result) => {
      const delayed = deferred<JazzBoardPageFirstCreateResult>()
      vi.mocked(createJazzBoardPageFirst).mockReset().mockReturnValueOnce(delayed.promise)
      const legacy = vi.fn()
      const current = attempt(legacy, true)
      expect(createJazzBoardPageFirst).toHaveBeenCalledOnce()
      expect(createJazzBoardPageFirst).toHaveBeenCalledWith(scope.boardId, {
        layer_id: scope.rootId, markdown: "old draft", request_id: "old-request",
      }, scope.accountId, capability.value)
      current.replace(replacement)
      const handled = current.task.catch((error: unknown) => error)
      delayed.resolve(result)
      const error = await handled
      if (result.kind === "committed" || result.kind === "outcome_unknown") {
        expect(error).toBeInstanceOf(FirstPageSaveOutcomeUnknown)
      } else {
        const messages = {
          conflict: "The configuration changed in another window. Your input was not submitted again.",
          invalid: "Check the selected notes, fields and frame.",
          unavailable: "Page creation is unavailable. Your input is still in the form.",
        }
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe(messages[result.kind])
      }
      expect(current.read()).toBe(replacement)
      expect(current.retain).toHaveBeenCalledTimes(1)
      expect(legacy).not.toHaveBeenCalled()
    },
  )

  it("does not restore the old attempt if scope changes during pre-dispatch validation", async () => {
    let active: FirstPageSave | null = null
    const retain = vi.fn((value: FirstPageSave | null) => { active = value })
    const legacy = vi.fn()
    const task = saveFirstPageWithReceipt({
      scope, id: oldPageId, markdown: "old draft", prior: null,
      read: () => active, retain, legacy, capability: { kind: "explicitly-off" },
      requestId: () => "old-request",
      beforeDispatch: () => { active = replacement; return "old draft" },
    })
    await expect(task).rejects.toThrow("active first-save scope changed")
    expect(active).toBe(replacement)
    expect(retain).toHaveBeenCalledTimes(1)
    expect(legacy).not.toHaveBeenCalled()
  })
})
