import { describe, expect, it, vi } from "vitest"
import {
  FirstPageSaveOutcomeUnknown, saveFirstPageWithReceipt,
  type BoardFirstCreateClient,
} from "./first-save-ui"
import type { FirstPageSave } from "./first-save-reconciliation"

const scope = { accountId: "account", boardId: "board", rootId: null }
const id = "page-id"
const markdown = '{"blocks":[]}'
const receipt = {
  kind: "historical_commit" as const, receiptId: "receipt", pageId: id,
  bornLifetimeId: "lifetime", replayed: false,
}

function harness(client?: BoardFirstCreateClient) {
  let retained: FirstPageSave | null = null
  const read = () => retained
  const retain = (attempt: FirstPageSave | null) => { retained = attempt }
  const legacy = vi.fn(async () => {})
  const beforeDispatch = vi.fn()
  const requestId = vi.fn(() => "stable-request")
  const save = (body = markdown) => saveFirstPageWithReceipt({
    scope, id, markdown: body, prior: read(), read, retain,
    client, legacy, beforeDispatch, requestId,
  })
  return { read, retain, legacy, beforeDispatch, requestId, save }
}

describe("injected first Page Save client", () => {
  it("defaults off and preserves the existing ordinary note operation", async () => {
    const h = harness()
    await h.save()
    expect(h.legacy).toHaveBeenCalledOnce()
    expect(h.read()).toBeNull()
  })

  it("selects receipt path only after the injected server confirmation", async () => {
    const client = {
      isAvailable: vi.fn(async () => true),
      create: vi.fn(async () => receipt),
    }
    const h = harness(client)
    await h.save()
    expect(client.isAvailable).toHaveBeenCalledExactlyOnceWith(scope)
    expect(client.create).toHaveBeenCalledExactlyOnceWith(scope, {
      boardId: scope.boardId, rootId: scope.rootId, markdown,
      requestId: "stable-request",
    })
    expect(h.legacy).not.toHaveBeenCalled()
    expect(h.read()).toBeNull()
  })

  it("does not fall back after ambiguous receipt transport and blocks duplicates", async () => {
    const client = {
      isAvailable: vi.fn(async () => true),
      create: vi.fn(async () => { throw new TypeError("disconnected") }),
    }
    const h = harness(client)
    await expect(h.save()).rejects.toBeInstanceOf(FirstPageSaveOutcomeUnknown)
    expect(h.read()).toMatchObject({
      id, markdown, requestId: "stable-request", channel: "receipt", state: "unknown",
    })
    await expect(h.save()).rejects.toThrow("verified before retry")
    expect(client.create).toHaveBeenCalledOnce()
    expect(h.legacy).not.toHaveBeenCalled()
  })

  it("reuses the exact command only after explicit authoritative absence", async () => {
    const client = {
      isAvailable: vi.fn(async () => true),
      create: vi.fn()
        .mockRejectedValueOnce(new TypeError("lost reply"))
        .mockResolvedValueOnce({ ...receipt, replayed: true }),
    }
    const h = harness(client)
    await expect(h.save()).rejects.toBeInstanceOf(FirstPageSaveOutcomeUnknown)
    const unknown = h.read()
    expect(unknown?.state).toBe("unknown")
    // This transition is owned by checkFirstSave after a fresh validated Board read.
    h.retain({ ...unknown!, state: "retry-ready" })
    await expect(h.save('{"blocks":[1]}')).rejects.toThrow("verified before retry")
    await h.save()
    expect(client.create).toHaveBeenCalledTimes(2)
    expect(client.create.mock.calls[0][1].requestId).toBe(client.create.mock.calls[1][1].requestId)
    expect(h.read()).toBeNull()
    expect(h.legacy).not.toHaveBeenCalled()
  })

  it("fails closed when the injected receipt response does not match the page", async () => {
    const client = {
      isAvailable: vi.fn(async () => true),
      create: vi.fn(async () => ({ ...receipt, pageId: "wrong-page" })),
    }
    const h = harness(client)
    await expect(h.save()).rejects.toBeInstanceOf(FirstPageSaveOutcomeUnknown)
    expect(h.read()?.state).toBe("unknown")
    expect(h.legacy).not.toHaveBeenCalled()
  })

  it("does not dispatch when authority or scope changes during capability check", async () => {
    let h: ReturnType<typeof harness>
    const client = {
      isAvailable: vi.fn(async () => { h.retain(null); return true }),
      create: vi.fn(async () => receipt),
    }
    h = harness(client)
    await expect(h.save()).rejects.toThrow("active first-save scope changed")
    expect(client.create).not.toHaveBeenCalled()
    expect(h.legacy).not.toHaveBeenCalled()
  })

  it("does not downgrade a receipt retry to a legacy write if capability disappears", async () => {
    const client = {
      isAvailable: vi.fn(async () => false),
      create: vi.fn(async () => receipt),
    }
    const h = harness(client)
    h.retain({ id, markdown, requestId: "same", channel: "receipt", state: "retry-ready" })
    await expect(h.save()).rejects.toThrow("unavailable")
    expect(h.read()?.state).toBe("retry-ready")
    expect(h.legacy).not.toHaveBeenCalled()
  })
})
