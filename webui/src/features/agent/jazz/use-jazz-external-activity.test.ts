import {act,cleanup,renderHook} from "@testing-library/react"
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {useJazzExternalActivity} from "./use-jazz-external-activity"

const a={subjectId:"subject-a",accountId:"account-a",boardId:"11111111-1111-4111-8111-111111111111"}
const b={subjectId:"subject-b",accountId:"account-b",boardId:"22222222-2222-4222-8222-222222222222"}
const epoch="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",restart="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const state=(scope:typeof a,seq=1,overrides:Record<string,unknown>={})=>({board_id:scope.boardId,epoch,seq,status:"active",active_count:1,...overrides})
const reply=(value:unknown)=>Response.json(value)
const identity=(scope:typeof a)=>reply({signedIn:true,id:scope.subjectId,accountId:scope.accountId})
const deferred=()=>{let resolve!:(r:Response)=>void;const promise=new Promise<Response>(r=>{resolve=r});return {promise,resolve}}
const advance=async(ms=0)=>{await act(async()=>{await vi.advanceTimersByTimeAsync(ms)})}
type Props={scope:typeof a|null;observing:boolean}
const mount=(scope:typeof a|null=a,observing=true)=>renderHook((p:Props)=>useJazzExternalActivity(p.scope,p.observing),{initialProps:{scope,observing}})
describe("external activity polling",()=>{
  let vis:DocumentVisibilityState
  const requests=vi.fn<typeof fetch>()
  beforeEach(()=>{
    vi.useFakeTimers();vi.stubEnv("VITE_SASHAI_MCP_ACTIVITY","1")
    vis="visible";vi.spyOn(document,"visibilityState","get").mockImplementation(()=>vis)
    requests.mockReset();vi.stubGlobal("fetch",requests)
  })
  afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks()})
  it("flag off and embedded make no requests; observation uses exact same-origin scope and stops on exit",async()=>{
    vi.stubEnv("VITE_SASHAI_MCP_ACTIVITY","0")
    const {result,rerender}=mount()
    await advance(10000);expect(requests).not.toHaveBeenCalled();expect(result.current).toBeNull()
    vi.stubEnv("VITE_SASHAI_MCP_ACTIVITY","1");rerender({scope:a,observing:false})
    await advance(10000);expect(requests).not.toHaveBeenCalled()
    requests.mockResolvedValueOnce(reply(state(a))).mockResolvedValueOnce(identity(a))
    rerender({scope:a,observing:true});await advance()
    expect(result.current?.active_count).toBe(1)
    expect(requests.mock.calls[0]?.[0]).toBe("/patchboard-private/api/agent-activity?board_id="+a.boardId)
    expect(requests.mock.calls[0]?.[1]).toMatchObject({credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"x-expected-subject-id":a.subjectId,"x-expected-account-id":a.accountId}})
    expect(requests.mock.calls[1]?.[0]).toBe("/patchboard-private/api/me")
    const late=deferred();requests.mockReturnValueOnce(late.promise)
    await advance(1500);const signal=requests.mock.calls[2]?.[1]?.signal
    rerender({scope:a,observing:false});expect(signal?.aborted).toBe(true);expect(result.current).toBeNull()
    await act(async()=>late.resolve(reply(state(a,2))));await advance(15000)
    expect(requests).toHaveBeenCalledTimes(3)
  })
  it("scope and visibility changes abort in-flight reads and never expose late old-board results",async()=>{
    const old=deferred(),hidden=deferred()
    requests.mockReturnValueOnce(old.promise)
    const {result,rerender}=mount();await advance()
    const oldSignal=requests.mock.calls[0]?.[1]?.signal
    requests.mockResolvedValueOnce(reply(state(b,4))).mockResolvedValueOnce(identity(b))
    rerender({scope:b,observing:true});await advance()
    expect(oldSignal?.aborted).toBe(true);expect(result.current?.board_id).toBe(b.boardId)
    await act(async()=>old.resolve(reply(state(a,8))));await advance()
    expect(result.current?.board_id).toBe(b.boardId)
    requests.mockReturnValueOnce(hidden.promise);await advance(1500)
    const hiddenSignal=requests.mock.calls[3]?.[1]?.signal
    act(()=>{vis="hidden";document.dispatchEvent(new Event("visibilitychange"))})
    expect(hiddenSignal?.aborted).toBe(true);expect(result.current).toBeNull()
    await act(async()=>hidden.resolve(reply(state(b,5))));await advance(20000)
    expect(requests).toHaveBeenCalledTimes(4)
    requests.mockResolvedValueOnce(reply(state(b,6))).mockResolvedValueOnce(identity(b))
    act(()=>{vis="visible";document.dispatchEvent(new Event("visibilitychange"))});await advance()
    expect(result.current?.seq).toBe(6)
    rerender({scope:null,observing:true});expect(result.current).toBeNull()
  })
  it("stale, malformed, restart, wrong identity and timeout clear activity with bounded backoff",async()=>{
    requests.mockResolvedValueOnce(reply(state(a,2))).mockResolvedValueOnce(identity(a))
    const {result}=mount();await advance();expect(result.current?.seq).toBe(2)
    requests.mockResolvedValueOnce(reply(state(a,1))).mockResolvedValueOnce(identity(a))
    await advance(1500);expect(result.current).toBeNull()
    requests.mockResolvedValueOnce(reply(state(a,1,{epoch:restart}))).mockResolvedValueOnce(identity(a))
    await advance(3000);expect(result.current).toBeNull()
    requests.mockResolvedValueOnce(reply(state(a,2,{epoch:restart}))).mockResolvedValueOnce(identity(a))
    await advance(1500);expect(result.current?.epoch).toBe(restart)
    requests.mockResolvedValueOnce(reply(state(a,9))).mockResolvedValueOnce(identity(a))
    await advance(1500);expect(result.current).toBeNull()
    requests.mockResolvedValueOnce(reply(state(a,3,{epoch:restart,payload:"private fixture"})))
    await advance(3000);expect(result.current).toBeNull()
    requests.mockResolvedValueOnce(reply(state(a,4,{epoch:restart}))).mockResolvedValueOnce(identity(b))
    await advance(6000);expect(result.current).toBeNull()
    const hung=deferred();requests.mockReturnValueOnce(hung.promise)
    await advance(12000);const signal=requests.mock.calls.at(-1)?.[1]?.signal
    await advance(3000);expect(signal?.aborted).toBe(true);expect(result.current).toBeNull()
    const count=requests.mock.calls.length;await act(async()=>hung.resolve(reply(state(a,5,{epoch:restart}))))
    await advance(11999);expect(requests).toHaveBeenCalledTimes(count)
    requests.mockResolvedValueOnce(reply(state(a,6,{epoch:restart,status:"recent",active_count:0,last_tool:"update_canvas_entity",last_result:"committed"}))).mockResolvedValueOnce(identity(a))
    await advance(1);expect(result.current?.last_result).toBe("committed")
  })
})
