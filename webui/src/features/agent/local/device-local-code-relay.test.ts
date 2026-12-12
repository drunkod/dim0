import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {freshStore} from "@/test/canvas"
import {ScriptedLlm,toolTurn} from "@/test/llm"
import {runAgent} from "../engine/agent-loop"
import {stepsFromEvents} from "./agent-event-to-step"
import {discoverDeviceLocalCode,prepareDeviceLocalCodeTurn} from "./device-local-code-relay"
import {resolveDeviceLocalServices} from "../engine/services/device-local-policy"
import {agentResolveContext} from "../engine/services/context"
import {rememberVerifiedOfflineIdentity,forgetOfflineIdentity} from "@/features/board/jazz/jazz-offline-identity"
const mocks=vi.hoisted(()=>({identity:vi.fn(),desktop:false}))
vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:mocks.identity}))
vi.mock("@/platform",()=>({isTauri:()=>mocks.desktop}))
const actor={id:"subject-a",accountId:"account-a",name:"Fixture"}
const args={language:"python",code:"print(6*7)"}
const result={status:"success",stdout:"42\n",stderr:"",duration_ms:1}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status})
const f=vi.fn(),closed:(()=>void)[]=[]
const prepare=(active=()=>true)=>prepareDeviceLocalCodeTurn({boardId:"local-board",conversationId:"local-thread",runId:crypto.randomUUID(),active})
const posts=()=>f.mock.calls.filter(([,init])=>init?.method==="POST")
beforeEach(()=>{
  mocks.desktop=false;mocks.identity.mockReset().mockResolvedValue(actor)
  vi.spyOn(navigator,"onLine","get").mockReturnValue(true)
  rememberVerifiedOfflineIdentity({subjectId:actor.id,accountId:actor.accountId})
  f.mockReset().mockImplementation(async(_path,init)=>init?.method==="POST"?response(result):response({provider:"daytona",available:true}))
  vi.stubGlobal("fetch",f)
})
afterEach(()=>{for(const close of closed.splice(0))close();forgetOfflineIdentity();vi.unstubAllGlobals();vi.restoreAllMocks()})
async function ready(active=()=>true){
  const turn=await prepare(active);expect(turn?.tool.name).toBe("code_interpreter");closed.push(turn!.close);return turn!
}
async function run(turn:NonNullable<Awaited<ReturnType<typeof prepare>>>,decision:"deny"|"once",beforeDecision?:()=>void){
  const confirm=vi.fn(async()=>{beforeDecision?.();return decision})
  const llm=new ScriptedLlm([toolTurn("code_interpreter",args),{kind:"text",text:"Done"}])
  const events=[]
  for await(const ev of runAgent({userMessage:"Calculate",llm,tools:[turn.tool],ctx:{store:freshStore("local"),confirmTool:confirm}}))events.push(ev)
  expect(confirm).toHaveBeenCalledWith({name:"code_interpreter",args})
  return events
}
describe("Wave121 authenticated local interpreter",()=>{
  it("only exposes explicitly admitted online browser sandbox independently of saved key",async()=>{
    mocks.identity.mockResolvedValueOnce(null);expect(await prepare()).toBeNull();expect(f).not.toHaveBeenCalled()
    f.mockResolvedValueOnce(response({provider:"daytona",available:false}));expect(await prepare()).toBeNull()
    mocks.identity.mockResolvedValueOnce(actor).mockResolvedValueOnce({...actor,accountId:"other"});expect(await prepare()).toBeNull()
    mocks.desktop=true;expect(await discoverDeviceLocalCode()).toBeNull();mocks.desktop=false
    const ctx=agentResolveContext({signedIn:true,code:"saved-personal",online:true})
    expect(resolveDeviceLocalServices(ctx,{online:true,desktop:false}).code.mode).toBe("off")
    expect(resolveDeviceLocalServices(ctx,{online:true,desktop:false},false,false,false,true).code).toEqual({kind:"code",mode:"managed",provider:"daytona"})
    expect(resolveDeviceLocalServices(ctx,{online:false,desktop:false},false,false,false,true).code.mode).toBe("off")
    expect(resolveDeviceLocalServices(ctx,{online:true,desktop:true},false,false,false,true).code.mode).toBe("off")
    expect(posts()).toHaveLength(0)
  })
  it("requires engine consent, declines without dispatch, approved output becomes a completed transcript step",async()=>{
    const turn=await ready()
    expect(await turn.tool.run(args,{} as never)).toHaveProperty("error")
    await run(turn,"deny");expect(posts()).toHaveLength(0)
    const events=await run(turn,"once")
    expect(events.find(e=>e.type==="tool_result")).toMatchObject({result:{ok:true,stdout:"42\n",stderr:""}})
    expect(stepsFromEvents(events,"local-board").some(step=>step.type==="tool_call"&&step.state==="completed"&&JSON.stringify(step).includes("42"))).toBe(true)
    const [url,init]=posts()[0];expect(url).toBe("/patchboard-private/api/assistant-code/run?scope=device-local")
    expect(posts()).toHaveLength(1);expect(JSON.parse(init.body)).toEqual(args)
    const headers=new Headers(init.headers);expect(headers.get("x-expected-account-id")).toBe(actor.accountId)
    expect(headers.get("x-expected-subject-id")).toBe(actor.id);expect(headers.get("x-run-id")).toMatch(/^[a-f0-9-]{36}$/)
    expect(headers.has("x-provider-key")).toBe(false);expect(init.redirect).toBe("error");expect(init.credentials).toBe("same-origin")
    expect(JSON.stringify(init)).not.toContain("local-thread");expect(JSON.stringify(init)).not.toContain("local-board")
  })
  it("rejects replaced turn, changed actor and temporary offline transition during consent",async()=>{
    let active=true;const turn=await ready(()=>active)
    await run(turn,"once",()=>{active=false});expect(posts()).toHaveLength(0)
    const next=await ready();await run(next,"once",()=>{window.dispatchEvent(new Event("offline"));window.dispatchEvent(new Event("online"))})
    expect(posts()).toHaveLength(0)
    const third=await ready();await run(third,"once",()=>{mocks.identity.mockResolvedValue({...actor,id:"other"})})
    expect(posts()).toHaveLength(0)
  })
  it("discards late result after replacement or account change",async()=>{
    let active=true;const turn=await ready(()=>active)
    let release!:(r:Response)=>void
    f.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const pending=turn.tool.run(args,{confirmTool:async()=>"once"} as never)
    await vi.waitFor(()=>expect(posts()).toHaveLength(1));active=false;release(response(result))
    await expect(pending).rejects.toThrow("turn origin changed")
    const next=await ready()
    f.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const pending2=next.tool.run(args,{confirmTool:async()=>"once"} as never)
    await vi.waitFor(()=>expect(posts()).toHaveLength(2));mocks.identity.mockResolvedValue({...actor,id:"other"});release(response(result))
    await expect(pending2).rejects.toThrow("account changed")
  })
  it.each([
    {status:"timeout",stderr:"Execution deadline reached"},
    {status:"error",stderr:"Code execution exceeded its time limit"},
  ])("preserves typed interpreter failures in the transcript: $status",async({status,stderr})=>{
    const turn=await ready()
    f.mockResolvedValueOnce(response({status,stdout:"partial",stderr,duration_ms:50}))
    const events=await run(turn,"once")
    const step=stepsFromEvents(events,"local-board").find(item=>item.type==="tool_call")
    expect(posts()).toHaveLength(1)
    expect(step).toMatchObject({
      name:"code_interpreter",
      output:{type:"code_interpreter",status,stdout:"partial",stderr},
    })
  })
  it("does not retry timeout, quota or a closed turn",async()=>{
    const turn=await ready()
    f.mockResolvedValueOnce(response({status:"timeout",stdout:"",stderr:"Code execution exceeded its time limit",duration_ms:60000}))
    const timeout=await turn.tool.run(args,{confirmTool:async()=>"once"} as never)
    expect(timeout).toMatchObject({ok:false,error:"Code execution exceeded its time limit"});expect(posts()).toHaveLength(1)
    f.mockResolvedValueOnce(response({},429))
    const events=await run(turn,"once")
    expect(events.find(e=>e.type==="tool_result")).toMatchObject({result:{ok:false,tool:"code_interpreter",message:expect.stringContaining("429")}})
    expect(posts()).toHaveLength(2);turn.close()
    await expect(turn.tool.run(args,{confirmTool:async()=>"once"} as never)).rejects.toThrow("Service turn ended")
    expect(posts()).toHaveLength(2)
  })
})
