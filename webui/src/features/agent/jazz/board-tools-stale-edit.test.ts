import {afterEach,expect,it,vi} from "vitest"
import {executeToolCall,newConfirmGate} from "../engine/agent-loop"
import type {ToolContext} from "../engine/types"
import {jazzBoardTools} from "./board-tools"

const board="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const entity="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const command={entity_id:entity,expected_version:1,request_id:"ordinary-stale-edit",title:"Old proposal",markdown:"Old proposed body"}
const ctx={} as ToolContext
const json=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers:{"Content-Type":"application/json"}})
afterEach(()=>vi.unstubAllGlobals())

it("native model receives the exact MCP stale rejection without automatic retry or a rewritten request",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json(409,"Canvas version conflict"))
  vi.stubGlobal("fetch",fetch)
  const guard=vi.fn(),tools=jazzBoardTools(board,null,true,guard)
  const result=await executeToolCall("edit_note",command,tools,ctx,newConfirmGate())
  expect(result).toEqual({ok:false,error:"tool_rejected",tool:"edit_note",message:"VERSION_CONFLICT"})
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/canvas/patch")
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,entity_id:entity,expected_version:1,request_id:command.request_id,
    field_patch:{label_markdown:command.title,content_markdown:command.markdown}})
  expect(guard).toHaveBeenCalledTimes(1)
})

it("does not relabel request conflicts, uncertainty, source edits, ancestor fences or other HTTP failures",async()=>{
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch)
  const tools=jazzBoardTools(board,null,true,()=>{})
  const tool=tools.find(t=>t.name==="edit_note")!
  for(const [status,wire] of [[409,"Request ID conflict"],[503,"Commit outcome unknown"],[409,"SHEET_ANCESTRY_CHANGED"],[403,"Canvas version conflict"],[500,"Canvas version conflict"]] as const){
    fetch.mockResolvedValueOnce(json(status,wire))
    await expect(tool.run(command,ctx)).rejects.toMatchObject({name:"JazzCanvasApiError",status,operation:"patch"})
  }
  const base={entity_id:entity,expected_version:1,request_id:"other-edit"}
  for(const other of [{...base,mini_app_source:"function Widget(){return <div/>}"},{...base,applet_source:"<Widget/>"},
    {...base,markdown:"Nested",sheet_ancestry:[{id:board,version:1},{id:entity,version:1}]}]){
    fetch.mockResolvedValueOnce(json(409,"Canvas version conflict"))
    await expect(tool.run(other,ctx)).rejects.toMatchObject({name:"JazzCanvasApiError",status:409,operation:"patch",code:"Canvas version conflict"})
  }
  expect(fetch).toHaveBeenCalledTimes(8)
})

it("viewer lacks edit_note and a changed scope sends no request",async()=>{
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch)
  expect(jazzBoardTools(board,null,false,()=>{}).some(t=>t.name==="edit_note")).toBe(false)
  const tool=jazzBoardTools(board,null,true,()=>{throw Error("Board context changed")}).find(t=>t.name==="edit_note")!
  await expect(tool.run(command,ctx)).rejects.toThrow("Board context changed")
  expect(fetch).not.toHaveBeenCalled()
})
