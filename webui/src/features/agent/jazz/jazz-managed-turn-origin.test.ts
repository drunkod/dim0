import {beforeEach,describe,expect,it,vi} from "vitest"
import {IDBFactory} from "fake-indexeddb"
import {beginManagedTurnOrigin,completeManagedTurnOrigin,recoverManagedTurnOrigins} from "./jazz-managed-turn-origin"
import {journalJazzCommand,listPendingJazzCommands,jazzCommandWireBody} from "./jazz-thread-command-journal"

const a={subjectId:"subject-a",accountId:"account-a",boardId:"board-a",conversationId:"thread-a"}
const verify=async()=>{}
describe("managed turn origin metadata",()=>{
  beforeEach(()=>Object.defineProperty(globalThis,"indexedDB",{configurable:true,value:new IDBFactory()}))
  it("reopens pending correlation without changing the existing command journal or wire body",async()=>{
    const command={threadId:a.conversationId,scopeKey:a.boardId,expectedVersion:2,requestId:"immutable-transcript-request",change:{kind:"merge" as const,messages:[]}}
    const original=await journalJazzCommand(a,command)
    const submissionId=crypto.randomUUID(),row=await beginManagedTurnOrigin(a,submissionId,verify)
    expect(row.status).toBe("pending");expect(row.runId).not.toBe(submissionId)
    expect(Object.keys(row).sort()).toEqual(["accountId","boardId","createdAt","key","runId","status","subjectId","submissionId","threadId"])
    expect(await recoverManagedTurnOrigins(a,verify)).toEqual([row])
    expect(await beginManagedTurnOrigin(a,submissionId,verify)).toEqual(row)
    expect(await listPendingJazzCommands(a)).toEqual([original])
    expect(original.body).toBe(jazzCommandWireBody(command))
    expect(original.body).not.toContain(row.runId)
    const fresh=await beginManagedTurnOrigin(a,crypto.randomUUID(),verify)
    expect(fresh.runId).not.toBe(row.runId)
    await completeManagedTurnOrigin(row,verify)
    expect(await beginManagedTurnOrigin(a,submissionId,verify)).toEqual({...row,status:"completed"})
    await completeManagedTurnOrigin(row,verify)
    expect(await recoverManagedTurnOrigins(a,verify)).toEqual(expect.arrayContaining([{...row,status:"completed"},fresh]))
  })
  it("exact account, board and thread partition survives reopening; old completion cannot mark another row",async()=>{
    const submissionId=crypto.randomUUID(),row=await beginManagedTurnOrigin(a,submissionId,verify)
    const others=[{...a,subjectId:"subject-b"},{...a,accountId:"account-b"},{...a,boardId:"global"},{...a,conversationId:"thread-b"},{...a,conversationId:undefined}]
    for(const scope of others){
      expect(await recoverManagedTurnOrigins(scope,verify)).toEqual([])
      const other=await beginManagedTurnOrigin(scope,submissionId,verify)
      expect(other.runId).not.toBe(row.runId)
      await expect(completeManagedTurnOrigin({...other,runId:row.runId},verify)).rejects.toThrow("mismatch")
      expect(await recoverManagedTurnOrigins(scope,verify)).toEqual([other])
    }
    await completeManagedTurnOrigin(row,verify)
    expect(await recoverManagedTurnOrigins(a,verify)).toEqual([{...row,status:"completed"}])
    for(const scope of others)expect((await recoverManagedTurnOrigins(scope,verify))[0].status).toBe("pending")
  })
  it("fails closed on guard change and never calls fetch during recovery",async()=>{
    const fetch=vi.spyOn(globalThis,"fetch")
    try{
      const row=await beginManagedTurnOrigin(a,crypto.randomUUID(),verify)
      const changed=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error("Account changed"))
      await expect(recoverManagedTurnOrigins(a,changed)).rejects.toThrow("Account changed")
      await expect(completeManagedTurnOrigin(row,async()=>{throw Error("Account changed")})).rejects.toThrow("Account changed")
      expect(await recoverManagedTurnOrigins(a,verify)).toEqual([row])
      expect(fetch).not.toHaveBeenCalled()
    }finally{fetch.mockRestore()}
  })
})
