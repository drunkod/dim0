import { afterEach, describe, expect, it, vi } from "vitest"
import {
  createJazzBoardPageFirst,
  type JazzBoardPageFirstCreateCapability,
  type JazzBoardPageFirstCreateCommand,
} from "./jazz-canvas-api"

const boardId = "fc1ca26a-4e76-47d0-81d1-1b9ed7d1c848"
const accountId = "91b1719b-c5c7-4e51-8083-8d3b23143ee2"
const capability: JazzBoardPageFirstCreateCapability = {
  enabled: true, boardId, accountId, layerId: null,
}
const input: JazzBoardPageFirstCreateCommand = {
  layer_id: null, markdown: '{"blocks":[]}', request_id: "original-request",
}
const receipt = {
  kind: "historical_commit",
  receiptId: "receipt-1",
  pageId: "87c395a6794d47e88cf4b4d2ecf9775d",
  bornLifetimeId: "b76329c9-ecd2-4561-ad4f-2edd637ec836",
  replayed: false,
}

afterEach(() => vi.unstubAllGlobals())

describe("typed Board Page first-create client (not mounted)", () => {
  it("is default off and refuses stale or cross-account capability without I/O", async () => {
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    expect(await createJazzBoardPageFirst(boardId, input, accountId, undefined))
      .toEqual({kind:"unavailable"})
    expect(await createJazzBoardPageFirst(boardId, input, accountId,
      {...capability, accountId:"another"})).toEqual({kind:"unavailable"})
    expect(await createJazzBoardPageFirst(boardId, input, accountId,
      {...capability, boardId:"another"})).toEqual({kind:"unavailable"})
    expect(fetch).not.toHaveBeenCalled()
  })

  it("requires the exact confirmed layer and canonical lowercase identity before dispatch", async () => {
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    const layerId = "87c395a6794d47e88cf4b4d2ecf9775d"
    const otherAccount = "a1b1719b-c5c7-4e51-8083-8d3b23143ee2"
    expect(await createJazzBoardPageFirst(boardId, {...input, layer_id: layerId}, accountId, capability))
      .toEqual({kind:"unavailable"})
    expect(await createJazzBoardPageFirst(boardId, input, accountId, {...capability, layerId}))
      .toEqual({kind:"unavailable"})
    expect(await createJazzBoardPageFirst(boardId, input, otherAccount, capability))
      .toEqual({kind:"unavailable"})
    const uppercase = accountId.toUpperCase()
    expect(await createJazzBoardPageFirst(boardId, input, uppercase, {...capability, accountId: uppercase}))
      .toEqual({kind:"unavailable"})
    expect(fetch).not.toHaveBeenCalled()
  })

  it("accepts a capability for the exact non-root layer", async () => {
    const layerId = "87c395a6794d47e88cf4b4d2ecf9775d"
    const fetch = vi.fn(async () => Response.json(receipt, {status:201}))
    vi.stubGlobal("fetch", fetch)
    expect(await createJazzBoardPageFirst(boardId, {...input, layer_id: layerId}, accountId,
      {...capability, layerId})).toEqual({kind:"committed",receipt})
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("rejects malformed input before dispatch", async () => {
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    for (const bad of [
      {...input,request_id:"bad space"},
      {...input,markdown:"x".repeat(16_001)},
    ]) expect(await createJazzBoardPageFirst(boardId,bad,accountId,capability))
      .toEqual({kind:"invalid"})
    expect(await createJazzBoardPageFirst(boardId, {...input, layer_id:"not-an-id"}, accountId,
      {...capability, layerId:"not-an-id"})).toEqual({kind:"invalid"})
    expect(fetch).not.toHaveBeenCalled()
  })

  it("sends one exact POST with the existing account-bound cookie transport", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json(receipt, {status:201}))
    vi.stubGlobal("fetch", fetch)
    expect(await createJazzBoardPageFirst(boardId,input,accountId,capability))
      .toEqual({kind:"committed",receipt})
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, options] = fetch.mock.calls[0]
    expect(url).toBe("/patchboard-private/api/canvas/community-page/first-create")
    expect(options.method).toBe("POST")
    expect(options.credentials).toBe("include")
    expect(options.cache).toBe("no-store")
    expect((options.headers as Record<string,string>)["X-Expected-Account-Id"]).toBe(accountId)
    expect(JSON.parse(options.body as string)).toEqual({
      board_id: boardId, ...input,
    })
  })

  it("accepts only a valid historical receipt including replay", async () => {
    const fetch = vi.fn(async () => Response.json({...receipt,replayed:true}, {status:200}))
    vi.stubGlobal("fetch", fetch)
    expect(await createJazzBoardPageFirst(boardId,input,accountId,capability))
      .toEqual({kind:"committed",receipt:{...receipt,replayed:true}})
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("keeps ambiguous 503, rejected fetch and malformed 2xx as unknown: no fallback", async () => {
    for (const implementation of [
      async () => Response.json({error:"COMMIT_OUTCOME_UNKNOWN",read_before_retry:true},{status:503}),
      async () => {throw new TypeError("network disconnected")},
      async () => Response.json({unexpected:true},{status:201}),
      async () => Response.json({...receipt,receiptId:""},{status:201}),
    ]) {
      const fetch = vi.fn(implementation)
      vi.stubGlobal("fetch", fetch)
      expect(await createJazzBoardPageFirst(boardId,input,accountId,capability))
        .toEqual({kind:"outcome_unknown",readBeforeRetry:true})
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  })

  it("maps only documented server denials without trying the legacy write path", async () => {
    for (const [status, kind] of [
      [400,"invalid"],[409,"conflict"],[404,"unavailable"],
    ] as const) {
      const fetch = vi.fn(async () => Response.json({error: status === 400 ? "INVALID_PAGE_CONFIGURATION" : status === 409 ? "PAGE_CREATE_CONFLICT" : "PAGE_UNAVAILABLE"},{status}))
      vi.stubGlobal("fetch", fetch)
      expect(await createJazzBoardPageFirst(boardId,input,accountId,capability))
        .toEqual({kind})
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  })
  it("treats generic status codes and unrecognized error details as uncertain", async () => {
    for (const status of [400, 404, 409, 500]) {
      const fetch = vi.fn(async () => Response.json({error:"unrecognized"},{status}))
      vi.stubGlobal("fetch", fetch)
      expect(await createJazzBoardPageFirst(boardId,input,accountId,capability))
        .toEqual({kind:"outcome_unknown",readBeforeRetry:true})
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  })

})
