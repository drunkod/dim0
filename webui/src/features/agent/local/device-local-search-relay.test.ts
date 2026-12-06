import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {freshStore} from "@/test/canvas"
import {ScriptedLlm,toolTurn} from "@/test/llm"
import {runAgent} from "../engine/agent-loop"
import {collectSourceUrls} from "../engine/web-search"
import {discoverDeviceLocalSearchRelay,prepareDeviceLocalSearchTurn} from "./device-local-search-relay"
import {deviceSearchMode} from "../engine/services/device-local-policy"
import {rememberVerifiedOfflineIdentity,forgetOfflineIdentity} from "@/features/board/jazz/jazz-offline-identity"
const mocks=vi.hoisted(()=>({identity:vi.fn(),desktop:false}))
vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:mocks.identity}))
vi.mock("@/platform",()=>({isTauri:()=>mocks.desktop}))
const actor={id:"subject-a",accountId:"account-a",name:"Fixture"}
const source={url:"https://example.com/wave115",title:"Fixture",content:"Evidence"}
const caps={search:["tavily"],fetch:false,preview:false,localSearch:true}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status})
const f=vi.fn()
const prepare=(active=()=>true)=>prepareDeviceLocalSearchTurn({boardId:"local-board",conversationId:"local-thread",runId:crypto.randomUUID(),active})
const posts=()=>f.mock.calls.filter(([,init])=>init?.method==="POST")
const closed:(()=>void)[]=[]
beforeEach(()=>{
  mocks.desktop=false;mocks.identity.mockReset().mockResolvedValue(actor)
  vi.spyOn(navigator,"onLine","get").mockReturnValue(true)
  rememberVerifiedOfflineIdentity({subjectId:actor.id,accountId:actor.accountId})
  f.mockReset().mockImplementation(async(_path,init)=>init?.method==="POST"?response({answer:"",results:[source]}):response(caps))
  vi.stubGlobal("fetch",f)
})
afterEach(()=>{for(const close of closed.splice(0))close();forgetOfflineIdentity();vi.unstubAllGlobals();vi.restoreAllMocks()})
async function ready(active=()=>true){
  const turn=await prepare(active);expect(turn).not.toBeNull();closed.push(turn!.close);return turn!
}
async function run(turn:NonNullable<Awaited<ReturnType<typeof prepare>>>,decision:"deny"|"once",beforeDecision?:()=>void){
  const confirm=vi.fn(async()=>{beforeDecision?.();return decision})
  const llm=new ScriptedLlm([toolTurn("web_search",{query:"q"}),{kind:"text",text:"Done"}])
  const events=[]
  for await(const ev of runAgent({userMessage:"Search",llm,tools:[turn.tool],ctx:{store:freshStore("local"),confirmTool:confirm}}))events.push(ev)
  expect(confirm).toHaveBeenCalledWith({name:"web_search",args:{query:"q"}})
  return events
}
describe("authenticated device-local configured search",()=>{
  it("only verified enabled Tavily can register; saved browser key is not authority",async()=>{
    expect(deviceSearchMode("tavily","saved",{online:true,desktop:false})).toBe("off")
    expect(deviceSearchMode("tavily",null,{online:true,desktop:false},true)).toBe("managed")
    expect(deviceSearchMode("exa","saved",{online:true,desktop:false},true)).toBe("off")
    expect(deviceSearchMode("parallel",null,{online:true,desktop:false},true)).toBe("keyless")
    expect(deviceSearchMode("tavily","saved",{online:true,desktop:true},true)).toBe("byok")
    mocks.identity.mockResolvedValueOnce(null)
    expect(await prepare()).toBeNull();expect(f).not.toHaveBeenCalled()
    f.mockResolvedValueOnce(response({...caps,localSearch:false}))
    expect(await prepare()).toBeNull()
    expect(posts()).toHaveLength(0)
    mocks.desktop=true
    expect(await discoverDeviceLocalSearchRelay()).toBeNull()
    expect(f).toHaveBeenCalledTimes(1)
  })
  it("denial sends no execution request; approval sends only canonical query and scoped headers",async()=>{
    const turn=await ready()
    expect(turn.tool.name).toBe("web_search")
    await run(turn,"deny");expect(posts()).toHaveLength(0)
    const events=await run(turn,"once")
    expect(collectSourceUrls(events)).toEqual([source.url])
    expect(posts()).toHaveLength(1)
    const [url,init]=posts()[0];expect(url).toBe("/patchboard-private/api/assistant-web/search")
    const headers=new Headers(init.headers)
    expect(headers.get("x-expected-account-id")).toBe(actor.accountId)
    expect(headers.get("x-expected-subject-id")).toBe(actor.id)
    expect(headers.get("x-device-local-search")).toBe("1")
    expect(headers.get("x-run-id")).toMatch(/^[a-f0-9-]{36}$/)
    expect(headers.has("x-provider-key")).toBe(false)
    expect(init.redirect).toBe("error");expect(init.credentials).toBe("include")
    expect(JSON.parse(init.body)).toEqual({query:"q",engine:"tavily"})
    expect(JSON.stringify(init)).not.toContain("local-board")
    expect(JSON.stringify(init)).not.toContain("local-thread")
    expect(f.mock.calls.every(([path])=>String(path).startsWith("/patchboard-private/api/assistant-web/"))).toBe(true)
  })
  it("rejects account transition during discovery and after consent; no dispatch",async()=>{
    mocks.identity.mockResolvedValueOnce(actor).mockResolvedValueOnce({...actor,accountId:"other"})
    expect(await prepare()).toBeNull()
    const turn=await ready()
    await run(turn,"once",()=>{mocks.identity.mockResolvedValue({...actor,id:"other"})})
    expect(posts()).toHaveLength(0)
  })
  it("rejects obsolete turn and offline during confirmation",async()=>{
    let active=true;const turn=await ready(()=>active)
    await run(turn,"once",()=>{active=false});expect(posts()).toHaveLength(0)
    const online=await ready()
    await run(online,"once",()=>{vi.spyOn(navigator,"onLine","get").mockReturnValue(false)})
    expect(posts()).toHaveLength(0)
  })
  it("preserves provider quota error and never retries on legacy, BYOK or another provider",async()=>{
    const turn=await ready()
    f.mockResolvedValueOnce(response({},429))
    const events=await run(turn,"once")
    expect(events.find(e=>e.type==="tool_result")).toMatchObject({result:{ok:false,tool:"web_search",message:expect.stringContaining("429")}})
    expect(posts()).toHaveLength(1)
    turn.close()
    await expect(turn.tool.run({query:"q"},{confirmTool:async()=>"once"} as never)).rejects.toThrow("Service turn ended")
    expect(posts()).toHaveLength(1)
  })
  it("discards the provider response if account changes before it returns",async()=>{
    const turn=await ready()
    let release!:(r:Response)=>void
    f.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const pending=turn.tool.run({query:"q"},{confirmTool:async()=>"once"} as never)
    await vi.waitFor(()=>expect(posts()).toHaveLength(1))
    mocks.identity.mockResolvedValue({...actor,id:"other"})
    release(response({answer:"",results:[source]}))
    await expect(pending).rejects.toThrow("Local search account changed")
    expect(posts()).toHaveLength(1)
  })
})
