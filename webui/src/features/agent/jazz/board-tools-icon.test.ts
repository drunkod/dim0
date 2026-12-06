import { afterEach, describe, expect, it, vi } from "vitest"
import { jazzBoardTools } from "./board-tools"
import type { ToolContext } from "../engine/types"

const board="00000000-0000-4000-8000-000000000001"
const folder="00000000-0000-4000-8000-000000000002"
const id="00000000-0000-4000-8000-000000000003"
const ctx={} as ToolContext
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}})
afterEach(()=>vi.unstubAllGlobals())
describe("typed icon tools",()=>{
  it("sends a bounded icon command through the existing artifact and formatting routes",async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(json({id,version:1},201)).mockResolvedValueOnce(json({receiptId:"receipt",entities:[{id,version:2}],replayed:false}))
    vi.stubGlobal("fetch",fetch)
    const tools=jazzBoardTools(board,folder,true,()=>{})
    const create=tools.find(t=>t.name==="write_canvas_artifact")!
    const edit=tools.find(t=>t.name==="format_canvas_entity")!
    const command={id,title:"Home",artifact:{type:"icon",icon_name:"lucide:home",position:{x:20,y:30},size:{width:220,height:220},color:"#abcdef"}}
    expect(create.parameters.safeParse(command).success).toBe(true)
    expect(create.parameters.safeParse({...command,board_id:board}).success).toBe(false)
    expect(create.parameters.safeParse({...command,artifact:{...command.artifact,icon_name:"../../bad"}}).success).toBe(false)
    expect(await create.run(command,ctx)).toEqual({id,version:1})
    expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/canvas/create-artifact")
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...command,parent_id:folder})
    const patch={entity_id:id,expected_version:1,request_id:"icon-edit",patch:{icon_name:"lucide:star"}}
    expect(edit.parameters.safeParse(patch).success).toBe(true)
    expect(edit.parameters.safeParse({...patch,patch:{icon_name:"<svg>"}}).success).toBe(false)
    expect(await edit.run(patch,ctx)).toMatchObject({receiptId:"receipt",replayed:false})
    expect(fetch.mock.calls[1][0]).toBe("/patchboard-private/api/canvas/format")
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({board_id:board,...patch})
    const viewer=jazzBoardTools(board,folder,false,()=>{})
    expect(viewer.some(t=>t.name===create.name||t.name===edit.name)).toBe(false)
  })
  it("exposes the same documented domain failures as MCP without leaking arbitrary HTTP bodies",async()=>{
    const fetch=vi.fn().mockImplementation(()=>Promise.resolve(json({error:"Canvas access denied"},403)))
    vi.stubGlobal("fetch",fetch)
    const tools=jazzBoardTools(board,null,true,()=>{})
    const create=tools.find(t=>t.name==="write_canvas_artifact")!
    const edit=tools.find(t=>t.name==="format_canvas_entity")!
    const command={id,title:"Home",artifact:{type:"icon",icon_name:"lucide:home",position:{x:20,y:30},size:{width:220,height:220}}}
    expect(await create.run(command,ctx)).toEqual({error:"BOARD_ACCESS_DENIED"})
    const patch={entity_id:id,expected_version:1,request_id:"icon-edit",patch:{icon_name:"lucide:star"}}
    for(const [status,message,expected] of [
      [403,"Canvas access denied","BOARD_ACCESS_DENIED"],[400,"Invalid canvas payload","INVALID_ENTITY"],
      [409,"Canvas version conflict","VERSION_CONFLICT"],[409,"Request ID conflict","REQUEST_ID_CONFLICT"],
      [503,"Commit outcome unknown","COMMIT_OUTCOME_UNKNOWN: retry same request_id"],
    ] as const){
      fetch.mockResolvedValueOnce(json({error:message},status))
      expect(await edit.run(patch,ctx)).toEqual({error:expected})
    }
    fetch.mockResolvedValueOnce(json({error:"unexpected internal data"},500))
    await expect(edit.run(patch,ctx)).rejects.toThrow("HTTP 500")
  })
})
