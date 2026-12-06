import {afterEach,describe,expect,it,vi} from "vitest"
import type {ToolContext} from "../engine/types"
import {jazzBoardTools,formatCanvasInput} from "./board-tools"
import {LANGUAGE_OPTIONS} from "@/lib/shiki"
const board="00000000-0000-4000-8000-000000000001"
const folder="00000000-0000-4000-8000-000000000002"
const id="00000000-0000-4000-8000-000000000003"
const receipt={board_id:board,note_id:id}
const ctx={} as ToolContext
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}})
afterEach(()=>vi.unstubAllGlobals())
describe("canonical compatibility tools",()=>{
  it("binds the board and working folder, exposes only read to viewers, and keeps exact replay and read wire",async()=>{
    const view={board_id:board,title:"Board",notes:[{id,text:"Hello",x:40,y:45,author_id:id,author_name:"Original"}],truncated:false}
    const fetch=vi.fn().mockResolvedValueOnce(json(receipt,201)).mockResolvedValueOnce(json(receipt,201)).mockResolvedValueOnce(json(view))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn()
    const tools=jazzBoardTools(board,folder,true,guard)
    const create=tools.find(t=>t.name==="create_note")!,read=tools.find(t=>t.name==="read_board")!
    const cmd={text:"Hello",request_id:"legacy key"}
    expect(create.parameters.safeParse({...cmd,board_id:board}).success).toBe(false)
    expect(read.parameters.safeParse({board_id:board}).success).toBe(false)
    expect(await create.run(cmd,ctx)).toEqual(receipt)
    expect(await create.run({...cmd,parent_id:null},ctx)).toEqual(receipt)
    expect(await read.run({},ctx)).toEqual(view)
    expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/note")
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...cmd,parent_id:folder})
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({board_id:board,...cmd,parent_id:null})
    expect(fetch.mock.calls[2][0]).toBe("/patchboard-private/api/board?board_id="+board)
    expect(guard).toHaveBeenCalledTimes(6)
    const viewer=jazzBoardTools(board,null,false,guard)
    expect(viewer.some(t=>t.name==="create_note")).toBe(false)
    expect(viewer.some(t=>t.name==="read_board")).toBe(true)
  })
  it("returns the documented domain failures and refuses scope mismatches",async()=>{
    const fetch=vi.fn()
    vi.stubGlobal("fetch",fetch)
    const tools=jazzBoardTools(board,null,true,()=>{})
    const create=tools.find(t=>t.name==="create_note")!,read=tools.find(t=>t.name==="read_board")!
    const cmd={text:"Hello",request_id:"request"}
    for(const [status,error,expected] of [
      [403,"Canvas access denied","BOARD_WRITE_DENIED"],[409,"Request ID conflict","REQUEST_ID_CONFLICT"],
      [409,"Canvas version conflict","VERSION_CONFLICT"],[409,"LEGACY_MIGRATION_REQUIRED","LEGACY_MIGRATION_REQUIRED"],
      [503,"Commit outcome unknown","COMMIT_OUTCOME_UNKNOWN: retry same request_id"],
    ] as const){
      fetch.mockResolvedValueOnce(json({error},status))
      expect(await create.run(cmd,ctx)).toEqual({error:expected})
    }
    fetch.mockResolvedValueOnce(json({error:"Canvas access denied"},403))
    expect(await read.run({},ctx)).toEqual({error:"BOARD_ACCESS_DENIED"})
    fetch.mockResolvedValueOnce(json({...receipt,board_id:folder},201))
    await expect(create.run(cmd,ctx)).rejects.toThrow("Board scope changed")
  })
  it("only accepts the existing editor's language list and submits an exact code source/language patch",async()=>{
    const fetch=vi.fn().mockResolvedValue(json({receiptId:"receipt",entities:[{id,version:2,updatedBy:id}],replayed:false}))
    vi.stubGlobal("fetch",fetch)
    const cmd={entity_id:id,expected_version:1,request_id:"code-edit",patch:{code_source:"console.log(2)\n",code_language:"javascript"}}
    for(const option of LANGUAGE_OPTIONS)
      expect(formatCanvasInput.safeParse({...cmd,patch:{code_language:option.value}}).success).toBe(true)
    expect(formatCanvasInput.safeParse({...cmd,patch:{code_language:"unsupported"}}).success).toBe(false)
    expect(formatCanvasInput.safeParse({...cmd,patch:{code_source:"\u0000"}}).success).toBe(false)
    const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="format_canvas_entity")!
    await tool.run(cmd,ctx)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...cmd})
  })
})
