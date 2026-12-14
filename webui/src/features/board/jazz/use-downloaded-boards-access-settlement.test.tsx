import { act,cleanup,renderHook,waitFor } from "@testing-library/react"
import { expect,it,vi } from "vitest"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { listOfflineBoards,offlineAccessDeps,openOfflineBoard } from "./jazz-offline-access"
import { forgetOfflineIdentity,rememberVerifiedOfflineIdentity } from "./jazz-offline-identity"
import { offlineReplicaAccessLostEvent } from "./jazz-offline-replica"
import { useDownloadedBoards } from "./use-downloaded-boards"

vi.mock("./jazz-offline-access",()=>({
  listOfflineBoards:vi.fn(),offlineAccessDeps:vi.fn(),openOfflineBoard:vi.fn(),
}))

it("clears download state for a confirmed access end and stays empty on ordinary focus",async()=>{
  const scope={subjectId:"synthetic-subject",accountId:"synthetic-account",boardId:"synthetic-board"}
  const record:JazzBoardReplicaRecord={...scope,id:"synthetic-download",title:"Metadata only",downloadedAt:1,
    snapshot:{board_id:scope.boardId,role:"viewer",entities:[]}}
  const deps={} as Awaited<ReturnType<typeof offlineAccessDeps>>
  let finish!: (value:null)=>void
  const terminal=new Promise<null>(resolve=>{finish=resolve})
  vi.spyOn(navigator,"onLine","get").mockReturnValue(false)
  vi.stubGlobal("fetch",vi.fn(async()=>{throw Error("No fetch allowed in this state fixture")}))
  vi.mocked(offlineAccessDeps).mockResolvedValue(deps)
  vi.mocked(openOfflineBoard)
    .mockResolvedValueOnce(record)
    .mockImplementationOnce(()=>terminal)
    .mockResolvedValue(null)
  rememberVerifiedOfflineIdentity(scope)
  try {
    const reader=renderHook(()=>useDownloadedBoards(scope.boardId))
    await waitFor(()=>expect(reader.result.current?.rows).toEqual([record]))

    // The test starts this transition with a mocked confirmed result. No
    // pending read ever returns a board or its contents after this event.
    await act(async()=>{window.dispatchEvent(new CustomEvent(offlineReplicaAccessLostEvent,{detail:scope}))})
    await waitFor(()=>expect(openOfflineBoard).toHaveBeenCalledTimes(2))
    expect(reader.result.current).toBeNull()
    await act(async()=>{finish(null);await terminal})
    await waitFor(()=>expect(reader.result.current).toMatchObject({boardId:scope.boardId,online:false,rows:[],error:false}))

    await act(async()=>{window.dispatchEvent(new Event("focus"))})
    await waitFor(()=>expect(openOfflineBoard).toHaveBeenCalledTimes(3))
    await waitFor(()=>expect(reader.result.current?.rows).toEqual([]))
    expect(openOfflineBoard).toHaveBeenNthCalledWith(3,scope.boardId,deps)
    expect(listOfflineBoards).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    cleanup()
    forgetOfflineIdentity()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
