import {runAgent} from "../engine/agent-loop"
import {freshStore} from "@/test/canvas"
import {ScriptedLlm,toolTurn} from "@/test/llm"
import {beforeEach,describe,expect,it,vi} from "vitest"
import {createJazzCodeTools,discoverJazzCodeCapabilities,disabledJazzCodeCapabilities,emptyJazzCodeSettings,loadJazzCodeSettings,saveJazzCodeSettings} from "./jazz-code-services"

const scope={boardId:"51f65177-6a6b-4317-b4b2-bff853634ef8",accountId:"5a1bcf50-5978-4229-a79d-3dc475cb5c4e"}
const caps={managed:true,byok:true}
const settings={...emptyJazzCodeSettings(),key:"own-fixture"}
const result=()=>new Response(JSON.stringify({status:"success",stdout:"4\n",stderr:"",duration_ms:100}))
const args={language:"python",code:"print(2+2)"}
describe("Jazz code interpreter",()=>{
  beforeEach(()=>{vi.restoreAllMocks();Object.defineProperty(navigator,"onLine",{configurable:true,value:true})})
  it("only exposes configured, enabled, online tools",()=>{
    expect(createJazzCodeTools(disabledJazzCodeCapabilities,settings,scope,async()=>{})).toEqual([])
    expect(createJazzCodeTools(caps,{...settings,enabled:false},scope,async()=>{})).toEqual([])
    expect(createJazzCodeTools({managed:false,byok:true},emptyJazzCodeSettings(),scope,async()=>{})).toEqual([])
    expect(createJazzCodeTools({managed:false,byok:true},settings,scope,async()=>{}).map(t=>t.name)).toEqual(["code_interpreter"])
    Object.defineProperty(navigator,"onLine",{configurable:true,value:false})
    expect(createJazzCodeTools(caps,settings,scope,async()=>{})).toEqual([])
  })
  it("requires the actual engine consent gate; denial sends no code",async()=>{
    const transport=vi.spyOn(globalThis,"fetch").mockImplementation(async()=>result())
    const verify=vi.fn(async()=>{})
    const tools=createJazzCodeTools(caps,settings,scope,verify)
    expect(await tools[0].run(args,{} as never)).toHaveProperty("error")
    const run=async(decision:"deny"|"once")=>{
      const confirm=vi.fn(async()=>decision)
      const llm=new ScriptedLlm([toolTurn("code_interpreter",args),{kind:"text",text:"Done"}])
      const events=[]
      for await(const event of runAgent({userMessage:"Calculate",llm,tools,ctx:{store:freshStore("code"),confirmTool:confirm}}))events.push(event)
      expect(confirm).toHaveBeenCalledWith({name:"code_interpreter",args})
      return events
    }
    await run("deny");expect(transport).not.toHaveBeenCalled();expect(verify).not.toHaveBeenCalled()
    const events=await run("once")
    expect(transport).toHaveBeenCalledTimes(1)
    expect(events.some(event=>event.type==="tool_result"&&JSON.stringify(event.result).includes("4\\n"))).toBe(true)
  })
  it("retries managed quota exactly once with the BYOK key, not on uncertain failures",async()=>{
    const f=vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(new Response("{}",{status:429})).mockImplementationOnce(async()=>result())
    const verify=vi.fn(async()=>{})
    const tool=createJazzCodeTools(caps,settings,scope,verify)[0]
    const ctx={confirmTool:async()=>"once" as const} as never
    expect(await tool.run(args,ctx)).toMatchObject({ok:true,stdout:"4\n"})
    expect(f).toHaveBeenCalledTimes(2)
    const [url,first]=f.mock.calls[0], [,second]=f.mock.calls[1]
    if(typeof url!=="string")throw new Error("Expected same-origin URL string")
    expect(url).toContain("expected_account_id="+scope.accountId)
    expect(url).toContain("board_id="+scope.boardId)
    expect(new Headers(first?.headers).get("X-Provider-Key")).toBeNull()
    expect(new Headers(second?.headers).get("X-Provider-Key")).toBe("own-fixture")
    expect(first?.body).toBe(second?.body)
    f.mockReset().mockRejectedValueOnce(Error("lost response"))
    await expect(tool.run(args,ctx)).rejects.toThrow("lost response")
    expect(f).toHaveBeenCalledTimes(1)
  })
  it("global capabilities require no board and run uses the frozen thread and current committed revision",async()=>{
    const f=vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(new Response(JSON.stringify(caps))).mockImplementation(async()=>result())
    const global={boardId:"global",accountId:scope.accountId}
    expect(await discoverJazzCodeCapabilities(global)).toEqual(caps)
    const capabilityUrl=f.mock.calls[0][0]
    if(typeof capabilityUrl!=="string")throw Error("Expected same-origin URL string")
    const capability=new URL(capabilityUrl,"https://fixture.invalid")
    expect(capability.searchParams.get("scope")).toBe("global");expect(capability.searchParams.has("board_id")).toBe(false)
    const verify=vi.fn(async()=>{})
    const ctx={confirmTool:async()=>"once" as const} as never
    const absent=createJazzCodeTools(caps,settings,global,verify)[0]
    await expect(absent.run(args,ctx)).rejects.toThrow("originating conversation")
    expect(f).toHaveBeenCalledTimes(1)
    let version=2
    const tool=createJazzCodeTools(caps,settings,{...global,threadId:scope.boardId,expectedVersion:()=>version},verify)[0]
    version=3
    expect(await tool.run(args,ctx)).toMatchObject({ok:true,stdout:"4\n"})
    const requestUrl=f.mock.calls[1][0]
    if(typeof requestUrl!=="string")throw Error("Expected same-origin URL string")
    const request=new URL(requestUrl,"https://fixture.invalid")
    expect(request.searchParams.get("scope")).toBe("global")
    expect(request.searchParams.get("thread_id")).toBe(scope.boardId)
    expect(request.searchParams.get("expected_version")).toBe("3")
    expect(request.searchParams.has("board_id")).toBe(false)
  })
  it("stores keys only by explicit opt-in and never shares device preferences across accounts",()=>{
    const a="code-test-account-a",b="code-test-account-b"
    const values=new Map<string,string>()
    vi.stubGlobal("localStorage",{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)})
    try{
      saveJazzCodeSettings(a,settings);expect(loadJazzCodeSettings(a).key).toBe("")
      saveJazzCodeSettings(a,{...settings,rememberKey:true,autoAllow:true})
      expect(loadJazzCodeSettings(a)).toMatchObject({key:"own-fixture",rememberKey:true,autoAllow:true})
      expect(loadJazzCodeSettings(b)).toEqual(emptyJazzCodeSettings())
      saveJazzCodeSettings(a,{...settings,rememberKey:false})
      expect(localStorage.getItem(a+":code")).not.toContain("own-fixture")
    }finally{vi.unstubAllGlobals()}
  })
})
