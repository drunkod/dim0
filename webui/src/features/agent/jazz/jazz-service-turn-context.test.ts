import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {runAgent} from "../engine/agent-loop"
import {freshStore} from "@/test/canvas"
import {ScriptedLlm,toolTurn} from "@/test/llm"
import {createJazzServiceTurnContext,jazzServiceRunHeaders} from "./jazz-service-turn-context"
import {createJazzWebTools,discoverJazzWebCapabilities} from "./jazz-web-services"
import {createJazzCodeTools,discoverJazzCodeCapabilities,emptyJazzCodeSettings} from "./jazz-code-services"
import {getJazzDocumentParserCapabilities,parseJazzDocument} from "./jazz-document-parser"

const scope={subjectId:"subject-a",accountId:"account-a",boardId:"board-a",conversationId:"thread-a"}
const webCaps={search:["tavily" as const],fetch:true,preview:true}
const codeCaps={managed:true,byok:true}
const webSettings={engine:"tavily",fetchEnabled:true,previewEnabled:true}
const codeSettings={...emptyJazzCodeSettings(),key:"synthetic-own-key"}
const source="https://example.com/wave79",args={language:"python",code:"print(2+2)"}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status})
const searchReply={answer:"",results:[{url:source,title:"Fixture",content:"Evidence"}]}
const fetchReply={url:source,title:"Fixture",text:"Evidence"}
const codeReply={status:"success",stdout:"4",stderr:"",duration_ms:1}
const parsed={markdown:"read",pages:1,page_markdown:["read"]}
const ctx={confirmTool:async()=>"once" as const} as never
const verify=async()=>{}
const header=(init:RequestInit|undefined,name:string)=>new Headers(init?.headers).get(name)
const textBody=(init:RequestInit|undefined)=>{
  if(typeof init?.body!=="string")throw Error("Expected serialized request body")
  return init.body
}
describe("Jazz same-origin service run correlation",()=>{
  beforeEach(()=>{vi.restoreAllMocks();Object.defineProperty(navigator,"onLine",{configurable:true,value:true})})
  afterEach(()=>vi.restoreAllMocks())
  it("uses an immutable originating scope, distinct IDs per submission, and close-only lifetime",()=>{
    const mutable={...scope},runId=crypto.randomUUID(),turn=createJazzServiceTurnContext(mutable,verify,runId)
    mutable.conversationId="thread-b"
    expect(turn.scope).toEqual(scope);expect(Object.isFrozen(turn.scope)).toBe(true)
    expect(turn.runId).toBe(runId)
    expect(jazzServiceRunHeaders(turn,scope.accountId)).toEqual({"x-run-id":runId,"X-Expected-Account-Id":scope.accountId})
    for(const other of [{...scope,subjectId:"subject-b"},{...scope,accountId:"account-b"},{...scope,boardId:"board-b"},{...scope,conversationId:"thread-b"}])
      expect(()=>turn.assertScope(other)).toThrow("origin mismatch")
    expect(()=>jazzServiceRunHeaders(turn,"account-b")).toThrow("account mismatch")
    expect(()=>createJazzServiceTurnContext(scope,verify,"not-a-run")).toThrow("Invalid managed run ID")
    expect(createJazzServiceTurnContext(scope,verify).runId).not.toBe(runId)
    expect(jazzServiceRunHeaders(undefined)).toEqual({})
    turn.close();turn.close();expect(()=>turn.assertScope(scope)).toThrow("Service turn ended")
    expect(()=>jazzServiceRunHeaders(turn,scope.accountId)).toThrow("Service turn ended")
  })
  it("consent-denied search and code dispatch nothing, approved calls share one header and original payloads",async()=>{
    const turn=createJazzServiceTurnContext(scope,verify),f=vi.spyOn(globalThis,"fetch").mockImplementation(async(path)=>{
      if(typeof path!=="string")throw Error("Expected relay URL string")
      const url=path
      return response(url.endsWith("/search")?searchReply:url.endsWith("/fetch")?fetchReply:codeReply)
    })
    const tools=[...createJazzWebTools(webCaps,webSettings,verify,scope.accountId,turn),...createJazzCodeTools(codeCaps,codeSettings,scope,verify,turn)]
    const run=async(name:string,input:Record<string,unknown>,decision:"deny"|"once")=>{
      const confirm=vi.fn(async()=>decision)
      const llm=new ScriptedLlm([toolTurn(name,input),{kind:"text",text:"Done"}])
      for await(const event of runAgent({userMessage:"Fixture",llm,tools,ctx:{store:freshStore("wave79"),confirmTool:confirm}}))void event
      expect(confirm).toHaveBeenCalledWith({name,args:input})
    }
    await run("web_search",{query:"q"},"deny");await run("code_interpreter",args,"deny")
    expect(f).not.toHaveBeenCalled()
    await run("web_search",{query:"q"},"once");await run("fetch",{url:source},"once");await run("code_interpreter",args,"once")
    expect(f).toHaveBeenCalledTimes(3)
    for(const [,init] of f.mock.calls){
      expect(header(init,"x-run-id")).toBe(turn.runId);expect(header(init,"x-expected-account-id")).toBe(scope.accountId)
      expect(header(init,"x-provider-key")).toBeNull();expect(init?.redirect).toBe("error")
    }
    expect(f.mock.calls.map(([,init])=>JSON.parse(textBody(init)))).toEqual([{query:"q",engine:"tavily"},{url:source},args])
    turn.close()
    await expect(tools[0].run({query:"q"},ctx)).rejects.toThrow("Service turn ended")
    expect(f).toHaveBeenCalledTimes(3)
  })
  it("leaves capabilities, direct anonymous Parallel, and preview outside managed run transport",async()=>{
    const turn=createJazzServiceTurnContext(scope,verify)
    const f=vi.spyOn(globalThis,"fetch")
      .mockResolvedValueOnce(response(webCaps)).mockResolvedValueOnce(response(codeCaps))
      .mockResolvedValueOnce(response({jsonrpc:"2.0",result:{structuredContent:{results:[{url:source,title:"Keyless",excerpts:["text"]}]}}}))
      .mockResolvedValueOnce(response({url:source,title:"Preview",description:"text"}))
    await discoverJazzWebCapabilities(scope.accountId);await discoverJazzCodeCapabilities(scope)
    await createJazzWebTools(webCaps,{engine:"parallel",fetchEnabled:false},verify,scope.accountId,turn)[0].run({query:"q"},ctx)
    await createJazzWebTools(webCaps,{engine:null,fetchEnabled:false,previewEnabled:true},verify,scope.accountId,turn)[0].run({url:source},ctx)
    expect(f).toHaveBeenCalledTimes(4)
    for(const [,init] of f.mock.calls)expect(header(init,"x-run-id")).toBeNull()
    const [external,request]=f.mock.calls[2];expect(external).toBe("https://search.parallel.ai/mcp")
    expect(header(request,"x-expected-account-id")).toBeNull()
    expect(textBody(request)).not.toContain(turn.runId);expect(textBody(request)).not.toContain(scope.accountId)
  })
  it("retains code fallback ID and BYOK key routing, rejects wrong board/thread or late account change",async()=>{
    const turn=createJazzServiceTurnContext(scope,verify)
    const f=vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(response({},429)).mockImplementation(async()=>response(codeReply))
    const tool=createJazzCodeTools(codeCaps,codeSettings,scope,verify,turn)[0]
    expect(await tool.run(args,ctx)).toMatchObject({ok:true,stdout:"4"})
    expect(f).toHaveBeenCalledTimes(2)
    expect(f.mock.calls.map(([,init])=>header(init,"x-run-id"))).toEqual([turn.runId,turn.runId])
    expect(f.mock.calls.map(([,init])=>header(init,"x-provider-key"))).toEqual([null,codeSettings.key])
    expect(f.mock.calls[0][1]?.body).toBe(f.mock.calls[1][1]?.body)
    const next=createJazzServiceTurnContext(scope,verify)
    await createJazzCodeTools({managed:false,byok:true},codeSettings,scope,verify,next)[0].run(args,ctx)
    expect(header(f.mock.calls[2][1],"x-provider-key")).toBe(codeSettings.key)
    expect(header(f.mock.calls[2][1],"x-run-id")).toBe(next.runId)
    expect(next.runId).not.toBe(turn.runId)
    for(const wrong of [{...scope,accountId:"other"},{...scope,boardId:"other"},{...scope,conversationId:"other"},{...scope,subjectId:"other"}]){
      await expect(createJazzCodeTools(codeCaps,codeSettings,wrong,verify,turn)[0].run(args,ctx)).rejects.toThrow("origin mismatch")
    }
    const guard=vi.fn(async()=>{throw Error("Account changed")})
    await expect(createJazzWebTools(webCaps,webSettings,guard,scope.accountId,turn)[0].run({query:"q"},ctx)).rejects.toThrow("Account changed")
    expect(f).toHaveBeenCalledTimes(3)
    f.mockReset().mockRejectedValueOnce(Error("lost response"))
    await expect(tool.run(args,ctx)).rejects.toThrow("lost response");expect(f).toHaveBeenCalledTimes(1)
  })
  it("discards a late contextual web response after the originating account changes",async()=>{
    let same=true,release!:(r:Response)=>void
    const guard=async()=>{if(!same)throw Error("Account changed")}
    const turn=createJazzServiceTurnContext(scope,guard)
    const f=vi.spyOn(globalThis,"fetch").mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const pending=createJazzWebTools(webCaps,webSettings,guard,scope.accountId,turn)[0].run({query:"q"},ctx)
    await vi.waitFor(()=>expect(f).toHaveBeenCalledTimes(1))
    same=false;release(response(searchReply))
    await expect(pending).rejects.toThrow("Account changed")
  })
  it("binds only explicitly scoped PDF parse calls, preserves BYOK, and never inherits on standalone uploads",async()=>{
    const file=new File(["%PDF-"],"fixture.pdf",{type:"application/pdf"})
    const turn=createJazzServiceTurnContext(scope,verify)
    const f=vi.spyOn(globalThis,"fetch").mockImplementation(async(_path,init)=>response(init?.method==="POST"?parsed:{provider:"mistral",managed:true,byok:true}))
    await parseJazzDocument(scope.boardId,file,undefined,turn)
    expect(header(f.mock.calls[0][1],"x-run-id")).toBe(turn.runId)
    expect(header(f.mock.calls[0][1],"x-expected-account-id")).toBe(scope.accountId)
    expect(f.mock.calls[0][1]?.body).toBe(file);expect(f.mock.calls[0][1]?.redirect).toBe("error")
    await parseJazzDocument(scope.boardId,file,"own-parser-key",turn)
    expect(header(f.mock.calls[1][1],"x-run-id")).toBe(turn.runId)
    expect(header(f.mock.calls[1][1],"x-provider-key")).toBe("own-parser-key")
    await expect(parseJazzDocument("other-board",file,undefined,turn)).rejects.toThrow("origin mismatch")
    const other=createJazzServiceTurnContext(scope,async()=>{throw Error("Account changed")})
    await expect(parseJazzDocument(scope.boardId,file,undefined,other)).rejects.toThrow("Account changed")
    turn.close()
    await expect(parseJazzDocument(scope.boardId,file,undefined,turn)).rejects.toThrow("Service turn ended")
    await parseJazzDocument(scope.boardId,file)
    await getJazzDocumentParserCapabilities(scope.boardId)
    expect(f).toHaveBeenCalledTimes(4)
    for(const [,init] of f.mock.calls.slice(2)){expect(header(init,"x-run-id")).toBeNull();expect(header(init,"x-expected-account-id")).toBeNull()}
  })
})
