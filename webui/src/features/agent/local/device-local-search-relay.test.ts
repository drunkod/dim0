import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {freshStore} from "@/test/canvas"
import {ScriptedLlm,toolTurn} from "@/test/llm"
import {runAgent} from "../engine/agent-loop"
import {collectSourceUrls} from "../engine/web-search"
import {stepsFromEvents} from "./agent-event-to-step"
import {discoverDeviceLocalSearchRelay,prepareDeviceLocalSearchTurn,prepareDeviceLocalWebTurn} from "./device-local-search-relay"
import {deviceSearchMode,resolveDeviceLocalServices} from "../engine/services/device-local-policy"
import {agentResolveContext} from "../engine/services/context"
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

const fetched={url:source.url,title:"Extracted",text:"Exact fetched passage"}
const fetchCaps={search:[],fetch:true,preview:false,localSearch:false,localFetch:true}
const webPrepare=(active=()=>true,search=false)=>prepareDeviceLocalWebTurn({boardId:"local-board",conversationId:"local-thread",runId:crypto.randomUUID(),active},search)
async function fetchReady(active=()=>true,search=false){
  f.mockImplementation(async(_path,init)=>init?.method==="POST"?response(fetched):response(search?{...caps,fetch:true,localFetch:true}:fetchCaps))
  const turn=await webPrepare(active,search)
  expect(turn?.fetch?.name).toBe("fetch");closed.push(turn!.close)
  return turn!
}
async function runFetch(turn:NonNullable<Awaited<ReturnType<typeof webPrepare>>>,decision:"deny"|"once",beforeDecision?:()=>void){
  const confirm=vi.fn(async()=>{beforeDecision?.();return decision})
  const llm=new ScriptedLlm([toolTurn("fetch",{url:source.url}),{kind:"text",text:"Done"}])
  const events=[]
  for await(const ev of runAgent({userMessage:"Fetch",llm,tools:[turn.fetch!],ctx:{store:freshStore("local"),confirmTool:confirm}}))events.push(ev)
  expect(confirm).toHaveBeenCalledWith({name:"fetch",args:{url:source.url}})
  return events
}
describe("Wave120 device-local configured extraction",()=>{
  it("only exposes explicitly admitted fetch independently of search and saved credentials",async()=>{
    expect(await webPrepare()).toBeNull()
    f.mockResolvedValueOnce(response({...fetchCaps,localFetch:false}))
    expect(await webPrepare()).toBeNull()
    const turn=await fetchReady();expect(turn.search).toBeNull()
    const both=await fetchReady(()=>true,true);expect(both.search?.name).toBe("web_search")
    const ctx=agentResolveContext({signedIn:true,searchEngine:"parallel",online:true})
    expect(resolveDeviceLocalServices(ctx,{online:true,desktop:false},false,false,true).fetch).toEqual({kind:"fetch",mode:"managed",provider:"tavily"})
    expect(resolveDeviceLocalServices(ctx,{online:true,desktop:false},false,false,false).fetch.mode).toBe("off")
    expect(resolveDeviceLocalServices(ctx,{online:false,desktop:false},false,false,true).fetch.mode).toBe("off")
    expect(resolveDeviceLocalServices(ctx,{online:true,desktop:true},false,false,true).fetch.mode).toBe("off")
    expect(posts()).toHaveLength(0)
  })
  it("requires the actual confirmation gate; denial makes zero requests, approval one canonical fetch",async()=>{
    const turn=await fetchReady()
    await expect(turn.fetch!.run({url:source.url},{} as never)).resolves.toMatchObject({error:expect.any(String)})
    await runFetch(turn,"deny");expect(posts()).toHaveLength(0)
    const events=await runFetch(turn,"once")
    expect(collectSourceUrls(events)).toEqual([source.url])
    expect(events.find(e=>e.type==="tool_result")).toMatchObject({result:fetched})
    expect(posts()).toHaveLength(1)
    const [url,init]=posts()[0];expect(url).toBe("/patchboard-private/api/assistant-web/fetch")
    expect(JSON.parse(init.body)).toEqual({url:source.url});expect(init.redirect).toBe("error");expect(init.credentials).toBe("include")
    const h=new Headers(init.headers);expect(h.get("x-expected-account-id")).toBe(actor.accountId);expect(h.get("x-expected-subject-id")).toBe(actor.id)
    expect(h.get("x-device-local-search")).toBe("1");expect(h.get("x-run-id")).toMatch(/^[a-f0-9-]{36}$/);expect(h.has("x-provider-key")).toBe(false)
    expect(JSON.stringify(init)).not.toContain("local-board");expect(JSON.stringify(init)).not.toContain("local-thread")
  })
  it("discards stale board/chat, account, and temporary offline transition during confirmation",async()=>{
    let active=true;const turn=await fetchReady(()=>active)
    await runFetch(turn,"once",()=>{active=false});expect(posts()).toHaveLength(0)
    const next=await fetchReady()
    await runFetch(next,"once",()=>{window.dispatchEvent(new Event("offline"));window.dispatchEvent(new Event("online"))});expect(posts()).toHaveLength(0)
    const third=await fetchReady()
    await runFetch(third,"once",()=>{mocks.identity.mockResolvedValue({...actor,id:"other"})});expect(posts()).toHaveLength(0)
  })
  it("discards late provider content on replacement turn and rejects mismatched URL",async()=>{
    let active=true;const turn=await fetchReady(()=>active)
    let release!:(r:Response)=>void
    f.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const pending=turn.fetch!.run({url:source.url},{confirmTool:async()=>"once"} as never)
    await vi.waitFor(()=>expect(posts()).toHaveLength(1))
    active=false;release(response(fetched))
    await expect(pending).rejects.toThrow("turn origin changed")
    const next=await fetchReady()
    f.mockResolvedValueOnce(response({...fetched,url:"https://other.example/path"}))
    await expect(next.fetch!.run({url:source.url},{confirmTool:async()=>"once"} as never)).rejects.toThrow("unexpected URL")
    expect(posts()).toHaveLength(2)
  })
  it("preserves quota errors with exactly one request and no fallback",async()=>{
    const turn=await fetchReady()
    f.mockResolvedValueOnce(response({},429))
    const events=await runFetch(turn,"once")
    expect(events.find(e=>e.type==="tool_result")).toMatchObject({result:{ok:false,tool:"fetch",message:expect.stringContaining("429")}})
    expect(posts()).toHaveLength(1)
    turn.close()
    await expect(turn.fetch!.run({url:source.url},{confirmTool:async()=>"once"} as never)).rejects.toThrow("Service turn ended")
    expect(posts()).toHaveLength(1)
  })
})

const previewed={url:source.url,title:"Short preview title",description:"Verified preview text"}
const previewCaps={search:[],fetch:false,preview:true,localSearch:false,localPreview:true}
async function previewReady(active=()=>true){
  f.mockImplementation(async(_path,init)=>init?.method==="POST"?response(previewed):response(previewCaps))
  const turn=await webPrepare(active);expect(turn?.preview?.name).toBe("preview_link");closed.push(turn!.close);return turn!
}
async function runPreview(turn:NonNullable<Awaited<ReturnType<typeof webPrepare>>>,decision:"deny"|"once",beforeDecision?:()=>void){
  const confirm=vi.fn(async()=>{beforeDecision?.();return decision})
  const llm=new ScriptedLlm([toolTurn("preview_link",{url:source.url}),{kind:"text",text:"Done"}])
  const events=[]
  for await(const ev of runAgent({userMessage:"Preview",llm,tools:[turn.preview!],ctx:{store:freshStore("local"),confirmTool:confirm}}))events.push(ev)
  expect(confirm).toHaveBeenCalledWith({name:"preview_link",args:{url:source.url}})
  return events
}
describe("Wave122 independent configured preview",()=>{
  it("only explicit local preview admission registers; independent fetch/search and saved key do not grant it",async()=>{
    expect(await webPrepare()).toBeNull()
    f.mockResolvedValueOnce(response({...previewCaps,localPreview:false}));expect(await webPrepare()).toBeNull()
    f.mockResolvedValueOnce(response({...previewCaps,preview:false}));expect(await webPrepare()).toBeNull()
    const turn=await previewReady();expect(turn.search).toBeNull();expect(turn.fetch).toBeNull()
    expect(await prepare()).toBeNull()
    expect(posts()).toHaveLength(0)
  })
  it("denies without dispatch; approved result is a structured durable URL preview",async()=>{
    const turn=await previewReady()
    await expect(turn.preview!.run({url:source.url},{} as never)).resolves.toMatchObject({error:expect.any(String)})
    await runPreview(turn,"deny");expect(posts()).toHaveLength(0)
    const events=await runPreview(turn,"once")
    expect(collectSourceUrls(events)).toEqual([source.url])
    expect(events.find(e=>e.type==="tool_result")).toMatchObject({result:previewed})
    expect(stepsFromEvents(events,"local-board").find(s=>s.type==="tool_call")).toMatchObject({name:"preview_link",state:"completed",output:{type:"web_search",searchResults:[{type:"url",url:source.url,title:previewed.title,content:previewed.description}]}})
    expect(posts()).toHaveLength(1)
    const [url,init]=posts()[0];expect(url).toBe("/patchboard-private/api/assistant-web/preview")
    expect(JSON.parse(init.body)).toEqual({url:source.url});expect(init.redirect).toBe("error")
    const h=new Headers(init.headers);expect(h.get("x-expected-account-id")).toBe(actor.accountId);expect(h.get("x-expected-subject-id")).toBe(actor.id)
    expect(h.get("x-device-local-search")).toBe("1");expect(h.get("x-run-id")).toMatch(/^[a-f0-9-]{36}$/);expect(h.has("x-provider-key")).toBe(false)
    expect(JSON.stringify(init)).not.toContain("local-thread");expect(JSON.stringify(init)).not.toContain("local-board")
  })
  it("invalidates account, obsolete turn and temporary offline transition during consent",async()=>{
    let active=true;const turn=await previewReady(()=>active)
    await runPreview(turn,"once",()=>{active=false});expect(posts()).toHaveLength(0)
    const next=await previewReady();await runPreview(next,"once",()=>{window.dispatchEvent(new Event("offline"));window.dispatchEvent(new Event("online"))});expect(posts()).toHaveLength(0)
    const third=await previewReady();await runPreview(third,"once",()=>{mocks.identity.mockResolvedValue({...actor,id:"other"})});expect(posts()).toHaveLength(0)
  })
  it("discards late result and mismatched URL; quota has no fallback",async()=>{
    let active=true;const turn=await previewReady(()=>active)
    let release!:(r:Response)=>void
    f.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const pending=turn.preview!.run({url:source.url},{confirmTool:async()=>"once"} as never)
    await vi.waitFor(()=>expect(posts()).toHaveLength(1));active=false;release(response(previewed))
    await expect(pending).rejects.toThrow("turn origin changed")
    const next=await previewReady()
    f.mockResolvedValueOnce(response({...previewed,url:"https://other.example/"}))
    await expect(next.preview!.run({url:source.url},{confirmTool:async()=>"once"} as never)).rejects.toThrow("unexpected URL")
    f.mockResolvedValueOnce(response({},429))
    const events=await runPreview(next,"once")
    expect(events.find(e=>e.type==="tool_result")).toMatchObject({result:{ok:false,tool:"preview_link",message:expect.stringContaining("429")}})
    expect(posts()).toHaveLength(3);next.close()
    await expect(next.preview!.run({url:source.url},{confirmTool:async()=>"once"} as never)).rejects.toThrow("Service turn ended")
    expect(posts()).toHaveLength(3)
  })
})
