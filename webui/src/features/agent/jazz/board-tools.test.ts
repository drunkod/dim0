import { afterEach, describe, expect, it, vi } from "vitest"
import type { ToolContext } from "../engine/types"
import { jazzBoardTools } from "./board-tools"
import { jazzCanvasPageQuery, deleteJazzCanvasEntity } from "@/features/board/jazz/jazz-canvas-api"


describe("native assistant role-scoped discovery", () => {
  const reads = ["doc_search", "get_applet_state", "get_board_title", "get_canvas_entity", "learn_generate_applet", "learn_generate_diagram", "learn_generate_html_widget", "list_canvas_entities", "navigate", "search_notes"]

  it("only offers committed board reads to a viewer", () => {
    const tools = jazzBoardTools("board", null, false, () => {})
    expect(tools.map(tool => tool.name).sort()).toEqual(reads)
  })

  it("validates the shared canvas page query without accepting board overrides", () => {
    expect(jazzCanvasPageQuery.safeParse({parent_id:null,cursor:null}).success).toBe(true)
    expect(jazzCanvasPageQuery.safeParse({}).success).toBe(true)
    for (const invalid of [{board_id:"other"},{kind:"edge"},{parent_id:"bad"},{node_type:"Upper"},{cursor:"bad cursor"},{limit:501}])
      expect(jazzCanvasPageQuery.safeParse(invalid).success).toBe(false)
  })

  it("offers state version zero to a writer and rejects attempts to change board scope", () => {
    const tool = jazzBoardTools("board", null, true, () => {}).find(t => t.name === "update_applet_state")
    const input = { note_id: "00000000-0000-4000-8000-000000000001", expected_version: 0, value: { count: 1 } }
    expect(tool?.parameters.safeParse(input).success).toBe(true)
    expect(tool?.parameters.safeParse({ ...input, board_id: "another" }).success).toBe(false)
    expect(tool?.parameters.safeParse({ ...input, expected_version: -1 }).success).toBe(false)
  })

  it("edits title and body atomically, rejects applet combinations and empty patches", () => {
    const tool = jazzBoardTools("board", null, true, () => {}).find(t => t.name === "edit_note")
    const base = { entity_id: "00000000-0000-4000-8000-000000000001", expected_version: 1, request_id: "body" }
    expect(tool?.parameters.safeParse({ ...base, markdown: "New body" }).success).toBe(true)
    expect(tool?.parameters.safeParse({ ...base, title: "New title" }).success).toBe(true)
    expect(tool?.parameters.safeParse({ ...base, title: "New title", markdown: "New body" }).success).toBe(true)
    expect(tool?.parameters.safeParse({...base, applet_source:"<Widget />"}).success).toBe(true)
    expect(tool?.parameters.safeParse({...base, applet_source:"<Widget />", markdown:"Body"}).success).toBe(false)
    expect(tool?.parameters.safeParse({...base, applet_source:"<Widget />", title:"Title"}).success).toBe(false)
    expect(tool?.parameters.safeParse(base).success).toBe(false)
    expect(tool?.parameters.safeParse({ ...base, markdown: "x".repeat(16001) }).success).toBe(false)
  })


  it("binds an existing mini-app source edit to the typed versioned request",async()=>{
    const board="5a1bcf50-5978-4229-a79d-3dc475cb5c4e",entity="00000000-0000-4000-8000-000000000001"
    const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="edit_note")!
    const args={entity_id:entity,expected_version:3,request_id:"mini-app-edit",mini_app_source:"function Widget(){return <div>Updated</div>}"}
    expect(tool.parameters.safeParse(args).success).toBe(true)
    for(const mixed of [{title:"x"},{markdown:"x"},{applet_source:"<Widget/>"},{sheet_ancestry:[{id:entity,version:1},{id:board,version:1}]}])
      expect(tool.parameters.safeParse({...args,...mixed}).success).toBe(false)
    expect(jazzBoardTools(board,null,false,()=>{}).some(t=>t.name==="edit_note")).toBe(false)
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({version:4,replayed:false})))
    vi.stubGlobal("fetch",fetch)
    try{
      await tool.run(args,{} as ToolContext)
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,entity_id:entity,expected_version:3,request_id:"mini-app-edit",field_patch:{mini_app_source:args.mini_app_source}})
    }finally{vi.unstubAllGlobals()}
  })

  it("requires explicit confirmation and a stable versioned request for note restore", () => {
    const tool = jazzBoardTools("board", null, true, () => {}).find(t => t.name === "restore_latest_note_revision")
    const base = { entity_id: "00000000-0000-4000-8000-000000000001", expected_version: 2, request_id: "restore-1" }
    expect(tool?.parameters.safeParse(base).success).toBe(true)
    expect(tool?.parameters.safeParse({ ...base, confirmation: true }).success).toBe(false)
    expect(tool?.parameters.safeParse({ ...base, expected_version: 0 }).success).toBe(false)
    expect(tool?.parameters.safeParse({ ...base, board_id: "another" }).success).toBe(false)
  })

})

describe("native model board title parity",()=>{
  afterEach(()=>vi.unstubAllGlobals())
  const id="5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
  const title={board_id:id,title:"Original",version:1,origin:"default"}
  const ctx={} as ToolContext
  it("binds read to the admitted board and keeps rename writer-only",async()=>{
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify(title)))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn()
    const tools=jazzBoardTools(id,null,false,guard)
    const read=tools.find(t=>t.name==="get_board_title")!
    expect(tools.some(t=>t.name==="rename_board_title")).toBe(false)
    expect(read.parameters.safeParse({board_id:"other"}).success).toBe(false)
    expect(await read.run({},ctx)).toEqual(title)
    expect(guard).toHaveBeenCalledTimes(2)
    expect(fetch).toHaveBeenCalledWith("/patchboard-private/api/board-title?board_id="+id,expect.objectContaining({method:"GET",credentials:"include",cache:"no-store"}))
  })
  it("sends an exact manual versioned command and notifies the original views",async()=>{
    const result={...title,title:"Renamed",origin:"user",version:2,changed:true}
    const fetch=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify(result))))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn(),event=vi.fn()
    window.addEventListener("sashai:jazz-board-title-changed",event)
    try{
      const tool=jazzBoardTools(id,null,true,guard).find(t=>t.name==="rename_board_title")!
      const command={title:"Renamed",expected_version:1,request_id:"title-1"}
      expect(tool.parameters.safeParse({...command,origin:"auto"}).success).toBe(false)
      expect(tool.parameters.safeParse({...command,board_id:"other"}).success).toBe(false)
      expect(tool.parameters.safeParse({...command,title:"x".repeat(81)}).success).toBe(false)
      expect(tool.parameters.safeParse({...command,expected_version:0}).success).toBe(false)
      expect(await tool.run(command,ctx)).toEqual(result)
      expect(await tool.run(command,ctx)).toEqual(result)
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:id,...command,origin:"user"})
      expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body)
      expect(event.mock.calls[0][0].detail).toEqual({boardId:id})
      expect(guard).toHaveBeenCalledTimes(4)
      fetch.mockResolvedValueOnce(new Response("",{status:409}))
      await expect(tool.run({...command,request_id:"stale"},ctx)).rejects.toThrow()
      expect(event).toHaveBeenCalledTimes(2)
    }finally{window.removeEventListener("sashai:jazz-board-title-changed",event)}
  })
  it("does not submit after a changed scope",async()=>{
    const fetch=vi.fn();vi.stubGlobal("fetch",fetch)
    const tool=jazzBoardTools(id,null,true,()=>{throw Error("Board context changed")}).find(t=>t.name==="rename_board_title")!
    await expect(tool.run({title:"Renamed",expected_version:1,request_id:"x"},ctx)).rejects.toThrow("Board context changed")
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe("typed Sheet child and two-field transport",()=>{
  afterEach(()=>vi.unstubAllGlobals())
  const id="5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
  const parent="00000000-0000-4000-8000-000000000001"
  const child="00000000-0000-4000-8000-000000000002"
  const ctx={} as ToolContext
  it("uses explicit Sheet ancestry, not the current folder",async()=>{
    const result={receiptId:id,entities:[{id:child,sheetParentId:parent,version:1,updatedBy:id}],replayed:false}
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));vi.stubGlobal("fetch",fetch)
    const guard=vi.fn()
    const tool=jazzBoardTools(id,"working-folder",true,guard).find(t=>t.name==="create_sheet_child")!
    const command={id:child,sheet_parent_id:parent,title:"Child",markdown:"Body",request_id:"child-request"}
    expect(tool.parameters.safeParse(command).success).toBe(true)
    expect(tool.parameters.safeParse({...command,parent_id:parent}).success).toBe(false)
    expect(tool.parameters.safeParse({...command,board_id:parent}).success).toBe(false)
    expect(jazzBoardTools(id,null,false,guard).some(t=>t.name==="create_sheet_child")).toBe(false)
    expect(await tool.run(command,ctx)).toEqual(result)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/canvas/create-sheet-child")
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:id,...command})
    expect(guard).toHaveBeenCalledTimes(2)
  })
  it("sends both fields in one authenticated patch request",async()=>{
    const result={id:child,version:2,receiptId:id}
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));vi.stubGlobal("fetch",fetch)
    const tool=jazzBoardTools(id,null,true,()=>{}).find(t=>t.name==="edit_note")!
    const command={entity_id:child,expected_version:1,request_id:"pair",title:"New title",markdown:"New body"}
    expect(await tool.run(command,ctx)).toEqual(result)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/canvas/patch")
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:id,entity_id:child,expected_version:1,request_id:"pair",field_patch:{label_markdown:"New title",content_markdown:"New body"}})
  })
  it("native edit_note can send exact nested Sheet guard only with body",async()=>{
    const result={id:child,version:2,receiptId:id}
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));vi.stubGlobal("fetch",fetch)
    const tool=jazzBoardTools(id,null,true,()=>{}).find(t=>t.name==="edit_note")!
    const ancestry=[{id:parent,version:1},{id,version:2}]
    const command={entity_id:child,expected_version:1,request_id:"guarded",markdown:"Nested body",sheet_ancestry:ancestry}
    expect(tool.parameters.safeParse(command).success).toBe(true)
    expect(tool.parameters.safeParse({...command,title:"Not body only"}).success).toBe(false)
    expect(tool.parameters.safeParse({...command,sheet_ancestry:[]}).success).toBe(false)
    expect(await tool.run(command,ctx)).toEqual(result)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:id,entity_id:child,expected_version:1,request_id:"guarded",field_patch:{content_markdown:"Nested body"},sheet_ancestry:ancestry})
  })

})

describe("ordinary shape conversion",()=>{
  afterEach(()=>vi.unstubAllGlobals())
  it("uses the existing scoped format route and rejects semantic target types",async()=>{
    const board="5a1bcf50-5978-4229-a79d-3dc475cb5c4e",id="00000000-0000-4000-8000-000000000001"
    const command={entity_id:id,expected_version:1,request_id:"shape",patch:{shape_type:"ellipse"}}
    const result={receiptId:id,entities:[{id,version:2,updatedBy:board}],replayed:false}
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));vi.stubGlobal("fetch",fetch)
    const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="format_canvas_entity")!
    expect(tool.parameters.safeParse(command).success).toBe(true)
    for(const shape_type of ["folder","sheet","slide","applet","image","text"])
      expect(tool.parameters.safeParse({...command,patch:{shape_type}}).success).toBe(false)
    expect(await tool.run(command,{} as ToolContext)).toEqual(result)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/canvas/format")
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...command})
  })
})

describe("linked deletion consent and exact transport",()=>{
  afterEach(()=>vi.unstubAllGlobals())
  const board="5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
  const id="00000000-0000-4000-8000-000000000001"
  const link="00000000-0000-4000-8000-000000000002"
  it("denies without approval and sends both approved versions unchanged",async()=>{
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({id,deleted:true})))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn(),tool=jazzBoardTools(board,null,true,guard).find(t=>t.name==="delete_canvas_entity")!
    const command={entity_id:id,expected_version:3,incident_link:{entity_id:link,expected_version:4}}
    expect(tool.parameters.safeParse(command).success).toBe(true)
    expect(tool.parameters.safeParse({...command,incident_link:{...command.incident_link,board_id:board}}).success).toBe(false)
    expect(tool.parameters.safeParse({...command,incident_link:{entity_id:link,expected_version:0}}).success).toBe(false)
    const deny=vi.fn().mockResolvedValue("deny")
    expect(await tool.run(command,{confirmTool:deny} as unknown as ToolContext)).toEqual({error:"user_declined"})
    expect(fetch).not.toHaveBeenCalled()
    const allow=vi.fn().mockResolvedValue("once")
    expect(await tool.run(command,{confirmTool:allow} as unknown as ToolContext)).toEqual({id,deleted:true})
    expect(allow).toHaveBeenCalledWith({name:"delete_canvas_entity",args:command})
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...command})
  })
})

describe("two explicitly approved connectors",()=>{
  afterEach(()=>vi.unstubAllGlobals())
  it("preserves both IDs and versions through approval and native HTTP",async()=>{
    const board="5a1bcf50-5978-4229-a79d-3dc475cb5c4e",id="00000000-0000-4000-8000-000000000001"
    const incident_links=[{entity_id:"00000000-0000-4000-8000-000000000002",expected_version:4},{entity_id:"00000000-0000-4000-8000-000000000003",expected_version:6}]
    const command={entity_id:id,expected_version:3,incident_links}
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({id,deleted:true})));vi.stubGlobal("fetch",fetch)
    const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="delete_canvas_entity")!
    expect(tool.parameters.safeParse(command).success).toBe(true)
    expect(tool.parameters.safeParse({...command,incident_links:[incident_links[0]]}).success).toBe(false)
    expect(tool.parameters.safeParse({...command,board_id:board}).success).toBe(false)
    const deny=vi.fn().mockResolvedValue("deny")
    expect(await tool.run(command,{confirmTool:deny} as unknown as ToolContext)).toEqual({error:"user_declined"})
    expect(fetch).not.toHaveBeenCalled()
    const allow=vi.fn().mockResolvedValue("once")
    expect(await tool.run(command,{confirmTool:allow} as unknown as ToolContext)).toEqual({id,deleted:true})
    expect(allow).toHaveBeenCalledWith({name:"delete_canvas_entity",args:command})
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...command})
  })
})

describe("three explicitly approved connectors",()=>{
  afterEach(()=>vi.unstubAllGlobals())
  it("preserves all three IDs and versions through approval and native HTTP",async()=>{
    const board="5a1bcf50-5978-4229-a79d-3dc475cb5c4e",id="00000000-0000-4000-8000-000000000001"
    const incident_links=[{entity_id:"00000000-0000-4000-8000-000000000002",expected_version:4},{entity_id:"00000000-0000-4000-8000-000000000003",expected_version:6},{entity_id:"00000000-0000-4000-8000-000000000004",expected_version:8}]
    const command={entity_id:id,expected_version:3,incident_links}
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({id,deleted:true})));vi.stubGlobal("fetch",fetch)
    const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="delete_canvas_entity")!
    expect(tool.parameters.safeParse(command).success).toBe(true)
    expect(tool.parameters.safeParse({...command,incident_links:incident_links.slice(0,2)}).success).toBe(true)
    expect(tool.parameters.safeParse({...command,incident_links:[...incident_links,incident_links[0]]}).success).toBe(false)
    expect(tool.parameters.safeParse({...command,incident_links:[incident_links[0]]}).success).toBe(false)
    expect(tool.parameters.safeParse({...command,board_id:board}).success).toBe(false)
    const deny=vi.fn().mockResolvedValue("deny")
    expect(await tool.run(command,{confirmTool:deny} as unknown as ToolContext)).toEqual({error:"user_declined"})
    expect(fetch).not.toHaveBeenCalled()
    const allow=vi.fn().mockResolvedValue("once")
    expect(await tool.run(command,{confirmTool:allow} as unknown as ToolContext)).toEqual({id,deleted:true})
    expect(allow).toHaveBeenCalledWith({name:"delete_canvas_entity",args:command})
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...command})
  })
})

describe("native restore immutable command",()=>{
  afterEach(()=>vi.unstubAllGlobals())
  it("preserves exact board, entity, expected version and request id after explicit consent",async()=>{
    const board="5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
    const command={entity_id:"00000000-0000-4000-8000-000000000001",expected_version:2,request_id:"wave101-exact-restore"}
    const result={entity:{id:command.entity_id,boardId:board,kind:"node",version:3,updatedBy:"owner",payload:{id:command.entity_id,graphUid:board,version:3}},replayed:false}
    const fetcher=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify(result))))
    vi.stubGlobal("fetch",fetcher)
    const guard=vi.fn(),confirm=vi.fn().mockResolvedValue("allow")
    const tool=jazzBoardTools(board,null,true,guard).find(t=>t.name==="restore_latest_note_revision")!
    expect(await tool.run(command,{confirmTool:confirm} as unknown as ToolContext)).toEqual(result)
    expect(guard).toHaveBeenCalledTimes(2)
    expect(confirm).toHaveBeenCalledExactlyOnceWith({name:"restore_latest_note_revision",args:{entity_id:command.entity_id,expected_version:2}})
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/patchboard-private/api/canvas/restore-latest",expect.objectContaining({method:"POST",body:JSON.stringify({board_id:board,...command})}))
  })
})

describe("move_canvas_entities stale error parity",()=>{
  afterEach(()=>vi.unstubAllGlobals())
  const board="5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
  const first="00000000-0000-4000-8000-000000000001"
  const second="00000000-0000-4000-8000-000000000002"
  const parent="00000000-0000-4000-8000-000000000003"
  const command={entities:[{entity_id:first,expected_version:2},{entity_id:second,expected_version:1}],
    parent_id:parent,request_id:"stale-move"}
  const ctx={} as ToolContext
  const json=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers:{"Content-Type":"application/json"}})
  it("returns the exact stale code without changing versions or retrying",async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(json(409,"VERSION_CONFLICT"))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn()
    const tool=jazzBoardTools(board,null,true,guard).find(t=>t.name==="move_canvas_entities")!
    expect(await tool.run(command,ctx)).toEqual({error:"VERSION_CONFLICT"})
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/canvas/move")
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...command})
    expect(guard).toHaveBeenCalledTimes(1)
  })
  it("preserves hierarchy, denial, unrelated conflicts, and non-409 errors",async()=>{
    const fetch=vi.fn()
    vi.stubGlobal("fetch",fetch)
    const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="move_canvas_entities")!
    for(const [status,wire,code] of [
      [409,"ENTITY_HAS_LINKS","ENTITY_HAS_LINKS"],
      [409,"Request ID conflict",undefined],
      [409,"Canvas version conflict",undefined],
      [403,"Canvas access denied",undefined],
      [403,"VERSION_CONFLICT",undefined],
      [500,"VERSION_CONFLICT",undefined],
    ] as const){
      fetch.mockResolvedValueOnce(json(status,wire))
      await expect(tool.run(command,ctx)).rejects.toMatchObject({name:"JazzCanvasApiError",status,operation:"move entities",code})
    }
    fetch.mockResolvedValueOnce(new Response("not JSON",{status:409}))
    await expect(tool.run(command,ctx)).rejects.toMatchObject({name:"JazzCanvasApiError",status:409,code:undefined})
    // Even the exact wire code at HTTP 409 is not promoted for other routes.
    fetch.mockResolvedValueOnce(json(409,"VERSION_CONFLICT"))
    await expect(deleteJazzCanvasEntity(board,first,1)).rejects.toMatchObject({name:"JazzCanvasApiError",status:409,operation:"delete",code:undefined})
    expect(fetch).toHaveBeenCalledTimes(8)
  })
  it("does not submit after scope changes",async()=>{
    const fetch=vi.fn();vi.stubGlobal("fetch",fetch)
    const tool=jazzBoardTools(board,null,true,()=>{throw Error("Board context changed")}).find(t=>t.name==="move_canvas_entities")!
    await expect(tool.run(command,ctx)).rejects.toThrow("Board context changed")
    expect(fetch).not.toHaveBeenCalled()
  })
})
