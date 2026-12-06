import {afterEach,describe,expect,it,vi} from "vitest"
import {jazzBoardTools} from "./board-tools"
import type {ToolContext} from "../engine/types"

const board="5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
const outer="00000000-0000-4000-8000-000000000001"
const inner="00000000-0000-4000-8000-000000000002"
const foreign="00000000-0000-4000-8000-000000000003"
const page="00000000-0000-4000-8000-000000000004"
const note="00000000-0000-4000-8000-000000000005"
const ctx={} as ToolContext
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}})
const nav=(folder:string|null,parent:string|null)=>({folder_id:folder,parent_id:parent,breadcrumb:[],child_count:0,children:[]})

describe("native shared read and explicit navigation parity",()=>{
  afterEach(()=>vi.unstubAllGlobals())

  it("preserves the shared null absence without exposing a foreign entity or sending a write",async()=>{
    const fetch=vi.fn().mockImplementation(()=>Promise.resolve(json(null)))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn()
    const get=jazzBoardTools(board,null,false,guard).find(t=>t.name==="get_canvas_entity")!
    expect(await get.run({entity_id:note},ctx)).toBeNull()
    expect(await get.run({entity_id:foreign},ctx)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(guard).toHaveBeenCalledTimes(4)
    for(const [url,init] of fetch.mock.calls){
      expect(url.startsWith("/patchboard-private/api/canvas/entity?board_id="+board+"&entity_id=")).toBe(true)
      expect(init.method).toBe("GET")
      expect(init.credentials).toBe("include")
      expect(init.body).toBeUndefined()
    }
    const invalid=await get.run({board_id:foreign,entity_id:note},ctx)
    expect(invalid).toMatchObject({error:expect.stringContaining("invalid arguments")})
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("distinguishes an access denial from absence, and rechecks the live turn after a read",async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(json({error:"Canvas access denied"},403))
      .mockResolvedValueOnce(json(null))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn()
    const get=jazzBoardTools(board,null,false,guard).find(t=>t.name==="get_canvas_entity")!
    expect(await get.run({entity_id:note},ctx)).toEqual({error:"BOARD_ACCESS_DENIED"})
    guard.mockImplementationOnce(()=>{}).mockImplementationOnce(()=>{throw Error("Board context changed")})
    await expect(get.run({entity_id:note},ctx)).rejects.toThrow("Board context changed")
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("accepts explicit current_folder (including root null), keeps default working-folder behavior, and rejects invalid scope",async()=>{
    const fetch=vi.fn()
    vi.stubGlobal("fetch",fetch)
    const tools=jazzBoardTools(board,null,true,()=>{})
    const navigate=tools.find(t=>t.name==="navigate")!
    const create=tools.find(t=>t.name==="create_folder")!
    const sheet=tools.find(t=>t.name==="create_sheet_child")!
    expect(navigate.parameters.safeParse({target:"up",current_folder:null}).success).toBe(true)
    expect(navigate.parameters.safeParse({target:"up",current_folder:inner}).success).toBe(true)
    expect(navigate.parameters.safeParse({target:"up",current_folder:"bad"}).success).toBe(false)
    expect(navigate.parameters.safeParse({target:"up",board_id:foreign}).success).toBe(false)
    fetch.mockResolvedValueOnce(json(nav(outer,null)))
    expect(await navigate.run({target:"up",current_folder:inner},ctx)).toEqual(nav(outer,null))
    expect(JSON.parse(fetch.mock.calls.at(-1)![1].body)).toEqual({board_id:board,target:"up",current_folder:inner})
    fetch.mockResolvedValueOnce(json(nav(inner,outer)))
    await navigate.run({target:inner},ctx)
    expect(JSON.parse(fetch.mock.calls.at(-1)![1].body)).toEqual({board_id:board,target:inner,current_folder:outer})
    fetch.mockResolvedValueOnce(json({error:"Canvas access denied"},403))
    expect(await navigate.run({target:"up",current_folder:foreign},ctx)).toEqual({error:"BOARD_ACCESS_DENIED"})
    fetch.mockResolvedValueOnce(json({error:"Invalid canvas payload"},400))
    expect(await navigate.run({target:page},ctx)).toEqual({error:"INVALID_ENTITY"})
    // Both failed reads leave the previous working folder intact.
    fetch.mockResolvedValueOnce(json(nav(outer,null)))
    await navigate.run({target:"up"},ctx)
    expect(JSON.parse(fetch.mock.calls.at(-1)![1].body)).toEqual({board_id:board,target:"up",current_folder:inner})
    fetch.mockResolvedValueOnce(json(nav(null,null)))
    await navigate.run({target:"up",current_folder:null},ctx)
    expect(JSON.parse(fetch.mock.calls.at(-1)![1].body)).toEqual({board_id:board,target:"up",current_folder:null})
    fetch.mockResolvedValueOnce(json({id:note}))
    await create.run({id:note,title:"Root",x:1,y:2},ctx)
    expect(JSON.parse(fetch.mock.calls.at(-1)![1].body)).toEqual({board_id:board,id:note,title:"Root",x:1,y:2,parent_id:null})
    // A Sheet parent is a different explicit namespace, not a folder cursor.
    const input={id:note,sheet_parent_id:page,title:"Nested page",markdown:"Body",request_id:"sheet-proof"}
    fetch.mockResolvedValueOnce(json({replayed:false}))
    await sheet.run(input,ctx)
    expect(JSON.parse(fetch.mock.calls.at(-1)![1].body)).toEqual({board_id:board,...input})
  })
})
