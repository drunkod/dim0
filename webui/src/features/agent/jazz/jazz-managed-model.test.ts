import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
const {identity}=vi.hoisted(()=>({identity:vi.fn()}))
vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:identity}))
import {createJazzManagedClient,discoverJazzManagedModels,disabledJazzManagedModels} from "./jazz-managed-model"

const scope={subjectId:"subject-a",accountId:"account-a"}
const account={id:scope.subjectId,accountId:scope.accountId,name:"A"}
const capabilities={auto:true,models:["fixture-a","fixture-b"]}
const context={scope,capabilities}
const messages=[{role:"user" as const,content:"exact question"}]
const reply={...scope,choices:[{message:{role:"assistant",content:"answer"}}]}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status})
const fetcher=vi.fn()
describe("Jazz managed model transport",()=>{
  beforeEach(()=>{identity.mockReset();identity.mockResolvedValue(account);fetcher.mockReset();vi.stubGlobal("fetch",fetcher)})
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
    expect(Object.keys(init.headers).sort()).toEqual(["content-type","x-expected-account-id","x-expected-subject-id"])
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
})
