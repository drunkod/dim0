import { afterEach, describe, expect, it, vi } from "vitest"
import { jazzBoardTools } from "./board-tools"
import type { ToolContext } from "../engine/types"

const board="00000000-0000-4000-8000-000000000001"
const folder="00000000-0000-4000-8000-000000000002"
const id="00000000-0000-4000-8000-000000000003"
const ctx={} as ToolContext
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}})
const source="<section><h2>Legacy HTML</h2></section>"
const command={id,title:"HTML",note_type:"widget",markdown:source,x:20,y:30}
const patch={entity_id:id,expected_version:1,request_id:"widget-edit",widget_source:"<p>Edited HTML</p>"}
afterEach(()=>vi.unstubAllGlobals())
describe("typed legacy HTML widget tools",()=>{
  it("uses the current working folder and exact source patch, keeps mini-app frozen and Viewer read-only",async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(json({id,version:1},201)).mockResolvedValueOnce(json({id,version:2,replayed:false}))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn()
    const tools=jazzBoardTools(board,folder,true,guard)
    const create=tools.find(t=>t.name==="write_note")!
    const edit=tools.find(t=>t.name==="edit_note")!
    expect(create.parameters.safeParse(command).success).toBe(true)
    expect(create.parameters.safeParse({...command,note_type:"mini-app"}).success).toBe(false)
    expect(create.parameters.safeParse({...command,note_type:"code-sandbox"}).success).toBe(false)
    expect(create.parameters.safeParse({...command,board_id:board}).success).toBe(false)
    expect(await create.run(command,ctx)).toEqual({id,version:1})
    expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/canvas/write-note")
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...command,parent_id:folder})
    expect(edit.parameters.safeParse(patch).success).toBe(true)
    for(const extra of [{markdown:"Body"},{title:"Title"},{applet_source:"<Widget/>"},{board_id:board}])
      expect(edit.parameters.safeParse({...patch,...extra}).success).toBe(false)
    expect(await edit.run(patch,ctx)).toEqual({id,version:2,replayed:false})
    expect(fetch.mock.calls[1][0]).toBe("/patchboard-private/api/canvas/patch")
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({board_id:board,entity_id:id,expected_version:1,request_id:"widget-edit",field_patch:{widget_source:patch.widget_source}})
    expect(guard).toHaveBeenCalledTimes(4)
    const viewer=jazzBoardTools(board,folder,false,()=>{})
    expect(viewer.some(t=>t.name===create.name||t.name===edit.name)).toBe(false)
  })
  it("maps exact documented failures to the MCP domain outcomes",async()=>{
    const fetch=vi.fn()
    vi.stubGlobal("fetch",fetch)
    const tools=jazzBoardTools(board,null,true,()=>{})
    const create=tools.find(t=>t.name==="write_note")!
    const edit=tools.find(t=>t.name==="edit_note")!
    const detail="Widget source must be nonempty HTML markup without NUL characters (maximum 16000 characters)"
    fetch.mockResolvedValueOnce(json({error:"WIDGET_SOURCE_INVALID",detail},400))
    expect(await create.run(command,ctx)).toEqual({error:"WIDGET_SOURCE_INVALID: "+detail})
    fetch.mockResolvedValueOnce(json({error:"Canvas version conflict"},409))
    expect(await create.run(command,ctx)).toEqual({error:"VERSION_CONFLICT"})
    for(const [status,message,expected] of [
      [403,"Canvas access denied","BOARD_ACCESS_DENIED"],[400,"Invalid canvas payload","INVALID_ENTITY"],
      [409,"Canvas version conflict","VERSION_CONFLICT"],[409,"Request ID conflict","REQUEST_ID_CONFLICT"],
      [503,"Commit outcome unknown","COMMIT_OUTCOME_UNKNOWN: retry same request_id"],
    ] as const){
      fetch.mockResolvedValueOnce(json({error:message},status))
      expect(await edit.run(patch,ctx)).toEqual({error:expected})
    }
    fetch.mockResolvedValueOnce(json({error:"private unexpected response"},500))
    await expect(edit.run(patch,ctx)).rejects.toThrow("HTTP 500")
  })
  it("does not deliver a successful result to a changed account/board scope",async()=>{
    const fetch=vi.fn().mockResolvedValue(json({id,version:1},201))
    vi.stubGlobal("fetch",fetch)
    let calls=0
    const tools=jazzBoardTools(board,null,true,()=>{if(++calls>1)throw Error("scope changed")})
    await expect(tools.find(t=>t.name==="write_note")!.run(command,ctx)).rejects.toThrow("scope changed")
  })
})
