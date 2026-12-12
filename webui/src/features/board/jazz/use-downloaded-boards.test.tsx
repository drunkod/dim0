import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useDownloadedBoards } from "./use-downloaded-boards"
import { offlineAccessDeps, listOfflineBoards, openOfflineBoard } from "./jazz-offline-access"
import { offlineReplicaAccessLostEvent, type ReplicaIdentity } from "./jazz-offline-replica"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { readOfflineIdentity } from "./jazz-offline-identity"

vi.mock("./jazz-offline-access", () => ({
  offlineAccessDeps: vi.fn(), listOfflineBoards: vi.fn(), openOfflineBoard: vi.fn(),
  offlineLayer: vi.fn(), offlineNodeKind: vi.fn(), offlineNodeTitle: vi.fn(),
}))
vi.mock("./jazz-offline-identity", () => ({
  offlineIdentityEvent: "sashai:offline-identity-changed", offlineIdentityKey: "sashai:offline-board-identity",
  readOfflineIdentity: vi.fn(), sameOfflineIdentity: (a: ReplicaIdentity | null, b: ReplicaIdentity | null) => !!a && !!b && a.subjectId===b.subjectId && a.accountId===b.accountId,
}))

const binding={subjectId:"subject-a",accountId:"account-a"}
const row:JazzBoardReplicaRecord={id:"row-a",boardId:"board-a",subjectId:binding.subjectId,accountId:binding.accountId,title:"Fixture",downloadedAt:1,snapshot:{board_id:"board-a",role:"viewer",entities:[]}}
const deps={} as Awaited<ReturnType<typeof offlineAccessDeps>>

async function advance(ms=0) { await act(async()=>{ await vi.advanceTimersByTimeAsync(ms) }) }
function render(boardId:string|null="board-a") { return renderHook(({id})=>useDownloadedBoards(id),{initialProps:{id:boardId}}) }

beforeEach(()=>{
  vi.useFakeTimers(); vi.resetAllMocks(); vi.spyOn(navigator,"onLine","get").mockReturnValue(true)
  vi.mocked(readOfflineIdentity).mockReturnValue(binding)
  vi.mocked(offlineAccessDeps).mockResolvedValue(deps)
  vi.mocked(openOfflineBoard).mockResolvedValue(row)
  vi.mocked(listOfflineBoards).mockResolvedValue([row])
})
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks()})

describe("useDownloadedBoards",()=>{
  it("retries a transient online access rejection without exposing local rows first",async()=>{
    vi.mocked(openOfflineBoard).mockRejectedValueOnce(new Error("transport reset")).mockResolvedValue(row)
    const hook=render()
    await advance()
    expect(hook.result.current).toBeNull()
    expect(openOfflineBoard).toHaveBeenCalledTimes(1)
    await advance(250)
    expect(hook.result.current?.rows).toEqual([row])
    expect(openOfflineBoard).toHaveBeenCalledTimes(2)
  })

  it("does not retry a resolved denial",async()=>{
    vi.mocked(openOfflineBoard).mockResolvedValue(null)
    const hook=render()
    await advance()
    expect(hook.result.current?.rows).toEqual([])
    await advance(5000)
    expect(openOfflineBoard).toHaveBeenCalledTimes(1)
  })

  it("limits rejected loads to four attempts",async()=>{
    vi.mocked(openOfflineBoard).mockRejectedValue(new Error("transport reset"))
    const hook=render()
    await advance(); await advance(250); await advance(750); await advance(1500)
    expect(openOfflineBoard).toHaveBeenCalledTimes(4)
    expect(hook.result.current?.error).toBe(true)
  })

  it("cancels a scheduled retry when identity changes",async()=>{
    vi.mocked(openOfflineBoard).mockRejectedValueOnce(new Error("transport reset")).mockResolvedValue(null)
    const hook=render()
    await advance()
    vi.mocked(readOfflineIdentity).mockReturnValue({subjectId:"subject-b",accountId:"account-b"})
    await act(async()=>window.dispatchEvent(new Event("sashai:offline-identity-changed")))
    await advance(250)
    expect(openOfflineBoard).toHaveBeenCalledTimes(2)
    expect(hook.result.current?.rows).toEqual([])
    hook.unmount()
  })

  it("cancels a scheduled retry on unmount",async()=>{
    vi.mocked(openOfflineBoard).mockRejectedValue(new Error("transport reset"))
    const hook=render()
    await advance(); hook.unmount(); await advance(5000)
    expect(openOfflineBoard).toHaveBeenCalledTimes(1)
  })

  it("does not paint an old board after a scope switch",async()=>{
    let resolve:(row:JazzBoardReplicaRecord)=>void=()=>{}
    vi.mocked(openOfflineBoard).mockImplementationOnce(()=>new Promise(r=>{resolve=r})).mockResolvedValue(null)
    const hook=render()
    await advance()
    hook.rerender({id:"board-b"})
    await advance()
    expect(hook.result.current?.boardId).toBe("board-b")
    await act(async()=>resolve(row))
    expect(hook.result.current?.rows).toEqual([])
  })

  it("does not retry after an offline rejection",async()=>{
    vi.spyOn(navigator,"onLine","get").mockReturnValue(false)
    vi.mocked(openOfflineBoard).mockRejectedValue(new Error("offline"))
    const hook=render()
    await advance(); await advance(5000)
    expect(openOfflineBoard).toHaveBeenCalledTimes(1)
    expect(hook.result.current?.error).toBe(true)
  })
})

it("Wave106 mounted board reader drops cached rows on exact scoped replay denial",async()=>{
  const hook=render()
  await advance()
  expect(hook.result.current?.rows).toEqual([row])
  vi.mocked(openOfflineBoard).mockResolvedValue(null)
  const notify=async(detail:object)=>{await act(async()=>window.dispatchEvent(new CustomEvent(offlineReplicaAccessLostEvent,{detail})));await advance()}
  await notify({...binding,boardId:"other-board"})
  await notify({...binding,accountId:"other-account",boardId:row.boardId})
  expect(openOfflineBoard).toHaveBeenCalledTimes(1)
  expect(hook.result.current?.rows).toEqual([row])
  await notify({...binding,boardId:row.boardId})
  expect(openOfflineBoard).toHaveBeenCalledTimes(2)
  expect(hook.result.current?.rows).toEqual([])
  await advance(5000)
  expect(openOfflineBoard).toHaveBeenCalledTimes(2)
})
it("Wave106 access-loss refresh fences an older in-flight snapshot",async()=>{
  let resolve:(row:JazzBoardReplicaRecord)=>void=()=>{}
  vi.mocked(openOfflineBoard).mockImplementationOnce(()=>new Promise(r=>{resolve=r})).mockResolvedValue(null)
  const hook=render()
  await advance()
  await act(async()=>window.dispatchEvent(new CustomEvent(offlineReplicaAccessLostEvent,{detail:{...binding,boardId:row.boardId}})))
  await advance()
  expect(hook.result.current?.rows).toEqual([])
  await act(async()=>resolve(row))
  expect(hook.result.current?.rows).toEqual([])
})

it("keeps the active offline board mounted on focus but clears on exact access loss",async()=>{
  vi.spyOn(navigator,"onLine","get").mockReturnValue(false)
  const hook=render()
  await advance()
  expect(hook.result.current?.rows).toEqual([row])
  let settleFocus:(value:JazzBoardReplicaRecord)=>void=()=>{}
  let settleRemoval:(value:null)=>void=()=>{}
  vi.mocked(openOfflineBoard)
    .mockImplementationOnce(()=>new Promise(r=>{settleFocus=r}))
    .mockImplementationOnce(()=>new Promise(r=>{settleRemoval=r}))
  await act(async()=>window.dispatchEvent(new Event("focus")))
  expect(openOfflineBoard).toHaveBeenCalledTimes(2)
  expect(hook.result.current?.rows).toEqual([row])
  await act(async()=>window.dispatchEvent(new CustomEvent(offlineReplicaAccessLostEvent,{detail:{...binding,boardId:row.boardId}})))
  expect(openOfflineBoard).toHaveBeenCalledTimes(3)
  expect(hook.result.current).toBeNull()
  await act(async()=>settleFocus(row))
  expect(hook.result.current).toBeNull()
  await act(async()=>settleRemoval(null))
  expect(hook.result.current?.rows).toEqual([])
})
