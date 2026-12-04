import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
const {identity,byokResolver}=vi.hoisted(()=>({identity:vi.fn(),byokResolver:vi.fn()}))
vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:identity}))
vi.mock("../engine/services/local-llm",()=>({resolveAgentLlm:byokResolver}))
import {createJazzManagedClient,discoverJazzManagedModels,disabledJazzManagedModels,jazzManagedFailureNotice} from "./jazz-managed-model"

import {emptyJazzModelSettings,resolveJazzModel} from "./jazz-model-config"

const scope={subjectId:"subject-a",accountId:"account-a"}
const account={id:scope.subjectId,accountId:scope.accountId,name:"A"}
const capabilities={auto:true,models:["fixture-a","fixture-b"]}
const context={scope,capabilities}
const messages=[{role:"user" as const,content:"exact question"}]
const reply={...scope,choices:[{message:{role:"assistant",content:"answer"}}]}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status})
const fetcher=vi.fn()
describe("Jazz managed model transport",()=>{
  beforeEach(()=>{identity.mockReset();identity.mockResolvedValue(account);fetcher.mockReset();byokResolver.mockReset();vi.stubGlobal("fetch",fetcher)})
  afterEach(()=>vi.unstubAllGlobals())
  it("discovery is scoped, configured only by admitted catalog, and otherwise unavailable",async()=>{
    fetcher.mockResolvedValueOnce(response({...scope,...capabilities}))
    expect(await discoverJazzManagedModels(scope)).toEqual(capabilities)
    expect(fetcher.mock.calls[0]).toEqual(["/patchboard-private/api/assistant-model/capabilities",
      {credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"x-expected-account-id":scope.accountId,"x-expected-subject-id":scope.subjectId}}])
    for(const body of [{...scope,auto:true,models:[]},{...scope,...capabilities,accountId:"other"},
      {...scope,auto:true,models:["auto"]},{...scope,auto:false,models:["duplicate","duplicate"]}]){
      fetcher.mockResolvedValueOnce(response(body))
      expect(await discoverJazzManagedModels(scope)).toEqual(disabledJazzManagedModels)
    }
    fetcher.mockResolvedValueOnce(response({},503))
    expect(await discoverJazzManagedModels(scope)).toEqual(disabledJazzManagedModels)
    fetcher.mockRejectedValueOnce(Error("offline"))
    expect(await discoverJazzManagedModels(scope)).toEqual(disabledJazzManagedModels)
  })
  it("sends a single admitted canonical model request with no provider credentials",async()=>{
    fetcher.mockResolvedValueOnce(response(reply))
    expect(await createJazzManagedClient("auto",context).complete(messages,[])).toEqual({kind:"text",text:"answer"})
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url,init]=fetcher.mock.calls[0]
    expect(url).toBe("/patchboard-private/api/assistant-model/complete")
    expect(init).toMatchObject({method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
      headers:{"x-expected-account-id":scope.accountId,"x-expected-subject-id":scope.subjectId,"content-type":"application/json"}})
    expect(JSON.parse(init.body)).toEqual({model:"auto",messages})
    expect(Object.keys(init.headers).sort()).toEqual(["content-type","x-expected-account-id","x-expected-subject-id","x-run-id"])
    expect(init.headers["x-run-id"]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    fetcher.mockResolvedValueOnce(response({...scope,choices:[{message:{role:"assistant",content:null,
      tool_calls:[{id:"call-1",type:"function",function:{name:"tool_a",arguments:'{"x":1}'}}]}}]}))
    expect(await createJazzManagedClient("fixture-b",context).complete(messages,[{name:"tool_a",description:"tool",parameters:{type:"object"}}]))
      .toEqual({kind:"tool_calls",calls:[{id:"call-1",name:"tool_a",arguments:'{"x":1}'}]})
    expect(JSON.parse(fetcher.mock.calls[1][1].body).model).toBe("fixture-b")
    expect(()=>createJazzManagedClient("unavailable",context)).toThrow("Managed model unavailable")
  })
  it("discards a delayed reply after the authenticated identity changes",async()=>{
    let release!:(r:Response)=>void
    fetcher.mockImplementationOnce(()=>new Promise<Response>(resolve=>{release=resolve}))
    const promise=createJazzManagedClient("fixture-a",context).complete(messages,[])
    await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1))
    identity.mockResolvedValue({id:"subject-b",accountId:"account-b",name:"B"})
    release(response(reply))
    await expect(promise).rejects.toThrow("Account changed")
    expect(fetcher).toHaveBeenCalledTimes(1)
    await expect(createJazzManagedClient("auto",context).complete(messages,[])).rejects.toThrow("Account changed")
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it("does not retry or fall back on quota failure and rejects invalid response",async()=>{
    fetcher.mockResolvedValueOnce(response({error:"private upstream detail"},429))
    await expect(createJazzManagedClient("auto",context).complete(messages,[])).rejects.toThrow("Managed model request failed (429)")
    expect(fetcher).toHaveBeenCalledTimes(1)
    fetcher.mockResolvedValueOnce(response({...reply,subjectId:"other"}))
    await expect(createJazzManagedClient("auto",context).complete(messages,[])).rejects.toThrow("Account changed")
    fetcher.mockResolvedValueOnce(response({...scope,choices:[]}))
    await expect(createJazzManagedClient("auto",context).complete(messages,[])).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it("maps only managed denial to sanitized UI notice, never to a fallback",async()=>{
    for(const [status,notice] of [
      [403,"Managed model access denied. Reload to reconcile the conversation before retrying."],
      [429,"Managed model allowance exhausted. Reload to reconcile the conversation before retrying."],
    ] as const){
      fetcher.mockResolvedValueOnce(response({error:"private upstream detail"},status))
      const error=await createJazzManagedClient("fixture-a",context).complete(messages,[]).catch(e=>e)
      expect(jazzManagedFailureNotice(error)).toBe(notice)
      expect(error.message).not.toContain("private upstream detail")
    }
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(jazzManagedFailureNotice(Error("Managed model request failed (403)"))).toBeNull()
  })
  it("does not display a delayed denial after the authenticated identity changes",async()=>{
    let release!:(r:Response)=>void
    fetcher.mockImplementationOnce(()=>new Promise<Response>(resolve=>{release=resolve}))
    const pending=createJazzManagedClient("fixture-a",context).complete(messages,[])
    await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1))
    identity.mockResolvedValue({id:"subject-b",accountId:"account-b",name:"B"})
    release(response({error:"private upstream detail"},429))
    const error=await pending.catch(e=>e)
    expect(error.message).toBe("Account changed")
    expect(jazzManagedFailureNotice(error)).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it("same originating board client keeps run correlation on explicit retry and subsequent model calls; new threads and global runs get new IDs",async()=>{
    const settings={...emptyJazzModelSettings(),managedModel:"auto",models:{openai:"byok-model"},keys:{openai:"fixture-key"}}
    const origin=(boardId:string,conversationId:string)=>({...context,scope:{...scope,boardId,conversationId}})
    const client=resolveJazzModel(settings,origin("board-a","thread-a"))!
    fetcher.mockResolvedValueOnce(response({},503))
    await expect(client.complete(messages,[])).rejects.toThrow("Managed model request failed (503)")
    expect(fetcher).toHaveBeenCalledTimes(1)
    // Deliberately invoke the SAME logical client from the controlled test,
    // not automatic provider retry and not a new user submission.
    fetcher.mockImplementation(async()=>response(reply))
    await client.complete(messages,[])
    await client.complete([...messages,{role:"assistant",content:"earlier model turn"}],[])
    const runIds=()=>fetcher.mock.calls.map(c=>c[1].headers["x-run-id"] as string)
    expect(new Set(runIds()).size).toBe(1)
    await resolveJazzModel(settings,origin("board-a","thread-a"))!.complete(messages,[])
    await resolveJazzModel(settings,origin("board-a","thread-b"))!.complete(messages,[])
    const global=resolveJazzModel(settings,origin("global","global-thread"))!
    await global.complete(messages,[])
    await global.complete(messages,[])
    const ids=runIds()
    expect(new Set([ids[0],ids[3],ids[4],ids[5]]).size).toBe(4)
    expect(ids[6]).toBe(ids[5])
    const otherScope={subjectId:"subject-b",accountId:"account-b"}
    identity.mockResolvedValue({id:otherScope.subjectId,accountId:otherScope.accountId,name:"B"})
    await expect(client.complete(messages,[])).rejects.toThrow("Account changed")
    expect(fetcher).toHaveBeenCalledTimes(7)
    fetcher.mockResolvedValueOnce(response({...reply,...otherScope}))
    await resolveJazzModel(settings,{scope:otherScope,capabilities})!.complete(messages,[])
    expect(new Set([ids[0],ids[3],ids[4],ids[5],runIds()[7]]).size).toBe(5)
    expect(byokResolver).not.toHaveBeenCalled()
    const direct={complete:vi.fn()}
    byokResolver.mockReturnValue(direct)
    expect(resolveJazzModel({...settings,managedModel:undefined},context)).toBe(direct)
    expect(byokResolver).toHaveBeenCalledWith({provider:"openai",model:"byok-model",apiKey:"fixture-key"},{signedIn:false})
    expect(fetcher).toHaveBeenCalledTimes(8)
  })
  it("uses the supplied origin run ID without dispatch on construction, keeps discovery header-free and rejects invalid IDs",async()=>{
    const runId=crypto.randomUUID()
    const first=createJazzManagedClient("auto",{...context,runId})
    const recovered=createJazzManagedClient("auto",{...context,runId})
    expect(fetcher).not.toHaveBeenCalled()
    fetcher.mockImplementation(async()=>response(reply))
    await first.complete(messages,[])
    await recovered.complete(messages,[])
    expect(fetcher.mock.calls.map(c=>c[1].headers["x-run-id"])).toEqual([runId,runId])
    await createJazzManagedClient("auto",context).complete(messages,[])
    expect(fetcher.mock.calls[2][1].headers["x-run-id"]).not.toBe(runId)
    expect(()=>createJazzManagedClient("auto",{...context,runId:"invalid"})).toThrow("Invalid managed run ID")
    fetcher.mockResolvedValueOnce(response({...scope,...capabilities}))
    await discoverJazzManagedModels(scope)
    expect(fetcher.mock.calls[3][1].headers).not.toHaveProperty("x-run-id")
  })
})
