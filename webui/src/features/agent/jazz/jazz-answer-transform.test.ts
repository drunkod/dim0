import {beforeEach,describe,it,expect,vi} from "vitest"
import type {CanvasStore} from "@canvas-harness/core"
import {JazzCanvasApiError} from "@/features/board/jazz/jazz-canvas-api"
import {validateAnswerDiagram,runJazzAnswerTransform} from "./jazz-answer-transform"

const mocks=vi.hoisted(()=>({create:vi.fn(),resolve:vi.fn(),complete:vi.fn()}))
vi.mock("@/features/board/jazz/jazz-canvas-api",async importOriginal=>{
  const actual=await importOriginal<typeof import("@/features/board/jazz/jazz-canvas-api")>()
  return {...actual,createJazzAnswerDiagram:mocks.create,resolveJazzAnswerDiagram:mocks.resolve}
})
vi.mock("../engine/agent-loop",()=>({runAgent:async function* ({tools}: {tools:{run:(candidate:unknown)=>Promise<unknown>}[]}){
  await tools[0].run({nodes:[{id:"a",title:"A",markdown:"A"},{id:"b",title:"B",markdown:"B"}],links:[{source:"a",target:"b",label:"relates"}]})
  yield {type:"tool_result"}
}}))
vi.mock("@/features/board/harness/agent/beneath-border",()=>({beneathBorderOrigin:()=>({x:0,y:0})}))

const store={getSelection:()=>[]} as unknown as CanvasStore
const sourceVersions=[{entity_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",expected_version:3}]
const base=(extra:Record<string,unknown>={})=>({kind:"Mapify" as const,answer:"answer",boardId:"board",rootId:null,store,llm:{complete:mocks.complete},verify:vi.fn(async()=>{}),onCreated:vi.fn(),pendingKey:"pending",sourceVersions,...extra})
const receipt=(command:{nodes:{id:string}[];links:{id:string}[]})=>({receiptId:"receipt",replayed:false,entities:[...command.nodes.map(e=>({id:e.id,kind:"node" as const,version:1,updatedBy:"user"})),...command.links.map(e=>({id:e.id,kind:"link" as const,version:1,updatedBy:"user"}))]})

const nodes=[{id:"a",title:"A",markdown:"A"},{id:"b",title:"B",markdown:"B"},{id:"c",title:"C",markdown:"C"}]
const link=(source:string,target:string)=>({source,target,label:"relates"})
describe("answer diagram plan",()=>{
  it("accepts a connected rooted tree",()=>expect(()=>validateAnswerDiagram({nodes,links:[link("a","b"),link("a","c")]},"Mapify")).not.toThrow())
  it("rejects foreign node links",()=>expect(()=>validateAnswerDiagram({nodes,links:[link("a","b"),link("b","existing")]},"Schemify")).toThrow())
  it("rejects disconnected plans",()=>expect(()=>validateAnswerDiagram({nodes,links:[link("a","b")]},"Schemify")).toThrow())
  it("accepts schema cycles but rejects them for mind maps",()=>{
    const plan={nodes,links:[link("a","b"),link("b","c"),link("c","a")]}
    expect(()=>validateAnswerDiagram(plan,"Schemify")).not.toThrow()
    expect(()=>validateAnswerDiagram(plan,"Mapify")).toThrow()
  })
  it("allows disconnected Drawify edges only among generated nodes",()=>{
    expect(()=>validateAnswerDiagram({nodes,links:[link("a","b")]},"Drawify")).not.toThrow()
    expect(()=>validateAnswerDiagram({nodes,links:[link("a","missing")]},"Drawify")).toThrow()
  })

})

describe("guarded answer diagram commands",()=>{
  beforeEach(()=>{vi.clearAllMocks();sessionStorage.clear();mocks.resolve.mockResolvedValue({status:"pending_original_folder"})})
  it("includes source versions only on the fresh frozen command",async()=>{
    mocks.create.mockImplementation(async(_board,command)=>receipt(command))
    await runJazzAnswerTransform(base())
    const command=mocks.create.mock.calls[0][1]
    expect(command.source_versions).toEqual(sourceVersions)
    expect(JSON.parse(sessionStorage.getItem("pending")??"null")).toBeNull()
    expect(mocks.complete).not.toHaveBeenCalled()
  })
  it("retries a saved command unchanged despite new source versions",async()=>{
    const command={kind:"Mapify",parent_id:null,request_id:"saved",source_versions:sourceVersions,nodes:[{id:"11111111-1111-4111-8111-111111111111",title:"A",markdown:"A"},{id:"22222222-2222-4222-8222-222222222222",title:"B",markdown:"B"}],links:[{id:"33333333-3333-4333-8333-333333333333",source_id:"11111111-1111-4111-8111-111111111111",target_id:"22222222-2222-4222-8222-222222222222",label:"relates"}]}
    sessionStorage.setItem("pending",JSON.stringify(command))
    mocks.create.mockImplementation(async(_board,retried)=>receipt(retried))
    await runJazzAnswerTransform(base({sourceVersions:[{entity_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",expected_version:9}]}))
    expect(mocks.create.mock.calls[0][1]).toEqual(command)
    expect(mocks.complete).not.toHaveBeenCalled()
  })
  it("clears only a matching guarded pending command after confirmed cancellation",async()=>{
    mocks.create.mockRejectedValue(new JazzCanvasApiError(409,"create","DIAGRAM_REQUEST_CANCELED"))
    mocks.resolve.mockImplementation(async(_board,command)=>({status:"canceled",receiptId:"receipt",requestId:command.request_id}))
    const promise=runJazzAnswerTransform(base())
    await expect(promise).rejects.toThrow("Selection changed; select the notes again")
    expect(mocks.create).toHaveBeenCalledTimes(1)
    expect(mocks.complete).not.toHaveBeenCalled()
    expect(sessionStorage.getItem("pending")).toBeNull()
  })
  it("keeps a replaced pending command when cancellation resolves the older request",async()=>{
    mocks.create.mockRejectedValue(new JazzCanvasApiError(409,"create","DIAGRAM_REQUEST_CANCELED"))
    mocks.resolve.mockImplementation(async(_board,command)=>{
      sessionStorage.setItem("pending",JSON.stringify({...command,request_id:"replacement"}))
      return {status:"canceled",receiptId:"receipt",requestId:command.request_id}
    })
    await expect(runJazzAnswerTransform(base())).rejects.toThrow("Selection changed; select the notes again")
    expect(JSON.parse(sessionStorage.getItem("pending")??"null").request_id).toBe("replacement")
  })
  it("preserves frozen pending data on generic failure",async()=>{
    const command={kind:"Mapify",parent_id:null,request_id:"saved",source_versions:sourceVersions,nodes:[{id:"11111111-1111-4111-8111-111111111111",title:"A",markdown:"A"},{id:"22222222-2222-4222-8222-222222222222",title:"B",markdown:"B"}],links:[{id:"33333333-3333-4333-8333-333333333333",source_id:"11111111-1111-4111-8111-111111111111",target_id:"22222222-2222-4222-8222-222222222222",label:"relates"}]}
    sessionStorage.setItem("pending",JSON.stringify(command))
    mocks.create.mockRejectedValue(new Error("temporary failure"))
    await expect(runJazzAnswerTransform(base())).rejects.toThrow("temporary failure")
    expect(JSON.parse(sessionStorage.getItem("pending")??"null")).toEqual(command)
    expect(mocks.complete).not.toHaveBeenCalled()
  })
})
