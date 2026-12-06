import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { freshStore } from "@/test/canvas"
import { toolTurn, ScriptedLlm } from "@/test/llm"
import { runAgent } from "./agent-loop"
import { collectSourceUrls, makeWebSearchTool, resolveSearchClient } from "./web-search"
import { resolveFetchClient } from "./fetch-url"
import { deviceSearchMode } from "./services/device-local-policy"
import type { AgentEvent } from "./types"

const mocks = vi.hoisted(() => ({ relay:vi.fn(), native:vi.fn(), desktop:false }))
vi.mock("@/api",()=>({fetchWithAuthRaw:mocks.relay}))
vi.mock("@/platform",()=>({isTauri:()=>mocks.desktop}))
vi.mock("./services/desktop-http",async importOriginal=>{
  const original=await importOriginal<typeof import("./services/desktop-http")>()
  return {...original,tauriFetch:mocks.native,providerPostJson:async(url:string,body:unknown,headers:Record<string,string>)=>{
    const response=await mocks.native(url,{method:"POST",headers,body:JSON.stringify(body)})
    if(!response.ok)throw Error("Provider refused "+response.status)
    return response.json()
  }}
})
const direct=vi.fn()
const source={url:"https://example.com/fixture",title:"Fixture",excerpts:["Provider result"]}
const response=()=>new Response(JSON.stringify({jsonrpc:"2.0",result:{structuredContent:{results:[source]}}}),{headers:{"content-type":"application/json"}})

beforeEach(()=>{
  mocks.relay.mockReset();mocks.native.mockReset();mocks.desktop=false
  direct.mockReset().mockImplementation(async()=>response())
  vi.stubGlobal("fetch",direct)
  vi.spyOn(navigator,"onLine","get").mockReturnValue(true)
})
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})

const client=()=>resolveSearchClient({signedIn:true,engine:"parallel",deviceLocal:true,runId:"fixture-run"})
async function turn(decision:"deny"|"once"){
  const search=client();expect(search).not.toBeNull()
  const confirm=vi.fn(async()=>decision)
  const llm=new ScriptedLlm([toolTurn("web_search",{query:"fixture query"}),{kind:"text",text:"Done"}])
  const events:AgentEvent[]=[]
  for await(const event of runAgent({userMessage:"Search",llm,tools:[makeWebSearchTool(search!)],ctx:{store:freshStore("local"),confirmTool:confirm}}))events.push(event)
  expect(confirm).toHaveBeenCalledWith({name:"web_search",args:{query:"fixture query"}})
  return events
}

describe("device-only search execution",()=>{
  it("denial makes no request; approval invokes the intended direct provider and retains citation",async()=>{
    await turn("deny");expect(direct).not.toHaveBeenCalled();expect(mocks.relay).not.toHaveBeenCalled()
    const events=await turn("once")
    expect(direct).toHaveBeenCalledTimes(1)
    const [url,init]=direct.mock.calls[0] as [string,RequestInit]
    expect(url).toBe("https://search.parallel.ai/mcp")
    expect(JSON.parse(init.body as string).params.arguments).toEqual({objective:"fixture query",search_queries:["fixture query"]})
    for(const header of ["Authorization","Cookie","X-Provider-Key","X-Run-Id"])expect(new Headers(init.headers).has(header)).toBe(false)
    expect(collectSourceUrls(events)).toEqual([source.url])
    expect(mocks.relay).not.toHaveBeenCalled()
  })
  it.each(["transport","rate-limit","malformed"])("never falls back to legacy relay after %s failure",async(kind)=>{
    if(kind==="transport")direct.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    else if(kind==="rate-limit")direct.mockResolvedValueOnce(new Response("rate limit",{status:429}))
    else direct.mockResolvedValueOnce(new Response("not JSON"))
    const events=await turn("once")
    expect(events.find(e=>e.type==="tool_result")).toMatchObject({result:{ok:false,tool:"web_search"}})
    expect(direct).toHaveBeenCalledTimes(1);expect(mocks.relay).not.toHaveBeenCalled()
  })
  it("omits unsupported browser keyed search and fetch even with legacy signed-in state",()=>{
    const byok={engine:"tavily",apiKey:"synthetic"}
    expect(resolveSearchClient({signedIn:true,engine:byok.engine,byok,deviceLocal:true})).toBeNull()
    expect(resolveFetchClient({signedIn:true,deviceLocal:true})).toBeNull()
    expect(resolveFetchClient({signedIn:true})).not.toBeNull()
    expect(resolveSearchClient({signedIn:true,engine:byok.engine,byok})).not.toBeNull()
    expect(direct).not.toHaveBeenCalled();expect(mocks.relay).not.toHaveBeenCalled()
  })
  it("uses supported keyed desktop transports and rejects mismatched or unsupported provider",async()=>{
    mocks.desktop=true
    for(const engine of ["linkup","tavily","perplexity","exa"])expect(deviceSearchMode(engine,"synthetic")).toBe("byok")
    expect(deviceSearchMode("unknown","synthetic")).toBe("off")
    expect(resolveSearchClient({signedIn:true,deviceLocal:true,engine:"exa",byok:{engine:"tavily",apiKey:"synthetic"}})).toBeNull()
    mocks.native.mockResolvedValueOnce(new Response(JSON.stringify({results:[{url:source.url,title:source.title,text:"Provider result"}]})))
    const search=resolveSearchClient({signedIn:true,engine:"exa",byok:{engine:"exa",apiKey:"synthetic"},deviceLocal:true})
    expect(await search?.search("q")).toEqual([{url:source.url,title:source.title,content:"Provider result"}])
    expect(mocks.native).toHaveBeenCalledTimes(1)
    expect(mocks.native.mock.calls[0][0]).toBe("https://api.exa.ai/search")
    expect(mocks.relay).not.toHaveBeenCalled();expect(direct).not.toHaveBeenCalled()
  })
  it("gates offline selection and rechecks network after confirmation",async()=>{
    const search=client();expect(search).not.toBeNull()
    vi.spyOn(navigator,"onLine","get").mockReturnValue(false)
    expect(client()).toBeNull()
    expect(deviceSearchMode("exa","synthetic",{online:false,desktop:true})).toBe("off")
    await expect(search!.search("q")).rejects.toThrow("offline")
    expect(direct).not.toHaveBeenCalled();expect(mocks.native).not.toHaveBeenCalled();expect(mocks.relay).not.toHaveBeenCalled()
  })
})
