import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {act,cleanup,renderHook,waitFor} from "@testing-library/react"
import {IDBFactory} from "fake-indexeddb"
import {beginManagedTurnOrigin,completeManagedTurnOrigin,managedTurnRecoveryNotice} from "./jazz-managed-turn-origin"
import {useJazzManagedTurnRecovery} from "./use-jazz-managed-turn-recovery"
const {identity}=vi.hoisted(()=>({identity:vi.fn()}))
vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:identity}))
const a={subjectId:"subject-a",accountId:"account-a",boardId:"global",conversationId:"thread-a"}
const b={...a,conversationId:"thread-b"}
const other={...b,subjectId:"subject-b",accountId:"account-b"}
const authA={id:a.subjectId,accountId:a.accountId}
const authB={id:other.subjectId,accountId:other.accountId}
const verify=async()=>{}
describe("managed recovery projection",()=>{
  beforeEach(()=>{Object.defineProperty(globalThis,"indexedDB",{configurable:true,value:new IDBFactory()});identity.mockReset();identity.mockResolvedValue(authA)})
  afterEach(cleanup)
  it("only selected authorized thread projects pending status; completion stays completed",async()=>{
    const row=await beginManagedTurnOrigin(a,crypto.randomUUID(),verify)
    const {result,rerender}=renderHook(({scope,enabled})=>useJazzManagedTurnRecovery(scope,enabled),{initialProps:{scope:a,enabled:true}})
    await waitFor(()=>expect(result.current).toBe(managedTurnRecoveryNotice))
    rerender({scope:b,enabled:true});expect(result.current).toBe("")
    rerender({scope:a,enabled:false});expect(result.current).toBe("")
    await completeManagedTurnOrigin(row,verify)
    rerender({scope:a,enabled:true})
    await waitFor(()=>expect(result.current).toBe(""))
  })
  it("late read from previous thread/account cannot populate another scope",async()=>{
    await beginManagedTurnOrigin(a,crypto.randomUUID(),verify)
    let release!:(v:typeof authA)=>void
    identity.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const {result,rerender}=renderHook(scope=>useJazzManagedTurnRecovery(scope,true),{initialProps:a})
    await waitFor(()=>expect(identity).toHaveBeenCalledTimes(1))
    identity.mockResolvedValue(authB)
    rerender(other)
    await waitFor(()=>expect(identity.mock.calls.length).toBeGreaterThanOrEqual(3))
    await act(async()=>release(authA))
    expect(result.current).toBe("")
    identity.mockResolvedValue(authA)
    rerender(b);expect(result.current).toBe("")
    rerender(a)
    await waitFor(()=>expect(result.current).toBe(managedTurnRecoveryNotice))
  })
})
