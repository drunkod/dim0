import {beforeEach,describe,expect,it,vi} from "vitest"
import type {CanvasStore} from "@canvas-harness/core"
import {getJazzSelectionRunner,registerJazzSelectionRunner,runJazzSelectionAction,type JazzSelectionAction} from "./jazz-selection-actions"
import type {JazzCanvasRecord} from "@/features/board/jazz/jazz-canvas-api"
const mocks=vi.hoisted(()=>({get:vi.fn(),write:vi.fn(),diagram:vi.fn(),complete:vi.fn()}))
vi.mock("@/features/board/jazz/jazz-canvas-api",()=>({getJazzCanvasEntity:mocks.get,writeJazzNote:mocks.write}))
vi.mock("./jazz-answer-transform",()=>({runJazzAnswerTransform:mocks.diagram}))
vi.mock("@/features/board/harness/agent/beneath-border",()=>({beneathBorderOrigin:()=>({x:10,y:20})}))
const boardId="board",rootId="folder",id="note"
const note:JazzCanvasRecord={id,boardId,kind:"node",version:2,updatedBy:"user",payload:{id,graphUid:boardId,type:"note",parentId:rootId,label:{markdown:"Canonical title"},content:{markdown:"Canonical body"},style:{type:"sheet"}}}
const store={getSelection:()=>[id],getNode:()=>({id})} as unknown as CanvasStore
const request=(action:JazzSelectionAction)=>({action,boardId,rootId,selectedIds:[id],contextText:"STALE",store,accountKey:"account",llm:{complete:mocks.complete},verify:vi.fn(async()=>{})})
describe("Jazz selection actions",()=>{
  beforeEach(()=>{vi.clearAllMocks();sessionStorage.clear();mocks.get.mockImplementation(async(_board,entity)=>entity===id?note:null);mocks.diagram.mockImplementation(async(input)=>{input.onCreated("diagram");return {status:"created"}});mocks.complete.mockResolvedValue({kind:"text",text:"Vertaling"})})
  for(const action of ["summarize","mapify","schemify","quizify","explain","drawify"] as const)it("dispatches "+action+" from canonical selected data",async()=>{
    expect(await runJazzSelectionAction(request(action))).toEqual({status:"created",createdIds:["diagram"]})
    const call=mocks.diagram.mock.calls[0][0]
    expect(call.answer).toContain("Canonical body")
    expect(call.answer).not.toContain("STALE")
    expect(call.kind).toBe(action==="drawify"?"Drawify":action==="schemify"?"Schemify":"Mapify")
    expect(call.rootId).toBe(rootId)
    expect(call.sourceVersions).toEqual([{entity_id:id,expected_version:note.version}])
    expect(call.systemGuidance).toContain("plan_answer_diagram")
    if(action==="drawify")expect(call.systemGuidance).toContain("explicit bounded geometry")
  })
  it("uses a single committed translation and recovers a lost response by exact ID",async()=>{
    let saved:JazzCanvasRecord|null=null
    mocks.get.mockImplementation(async(_board,entity)=>entity===id?note:saved?.id===entity?saved:null)
    mocks.write.mockImplementation(async(_board,plan)=>{
      saved={id:plan.id,boardId,kind:"node",version:1,updatedBy:"user",payload:{id:plan.id,graphUid:boardId,type:"note",parentId:plan.parent_id,label:{markdown:plan.title},content:{markdown:plan.markdown},style:{type:"sheet"}}}
      throw new Error("response lost")
    })
    const result=await runJazzSelectionAction({...request("translate"),targetLanguage:"Dutch"})
    expect(result.status).toBe("created")
    expect(result.createdIds).toHaveLength(1)
    expect(mocks.write).toHaveBeenCalledTimes(1)
    expect(mocks.complete.mock.calls[0][0][1].content).toContain("Canonical body")
  })
  it("rejects foreign layer or lost scope before any model request",async()=>{
    mocks.get.mockResolvedValue({...note,payload:{...note.payload,parentId:"elsewhere"}})
    await expect(runJazzSelectionAction(request("mapify"))).rejects.toThrow("no longer available")
    const req=request("translate")
    req.verify.mockRejectedValue(new Error("scope changed"))
    await expect(runJazzSelectionAction({...req,targetLanguage:"Dutch"})).rejects.toThrow("scope changed")
    expect(mocks.diagram).not.toHaveBeenCalled();expect(mocks.complete).not.toHaveBeenCalled();expect(mocks.write).not.toHaveBeenCalled()
  })
  it("does not let a stale registration cleanup remove a newer runner",()=>{
    const first=registerJazzSelectionRunner({boardId,available:false,run:vi.fn()})
    const second=registerJazzSelectionRunner({boardId,available:true,run:vi.fn()})
    first();expect(getJazzSelectionRunner(boardId)?.available).toBe(true)
    second();expect(getJazzSelectionRunner(boardId)).toBeNull()
  })
})
