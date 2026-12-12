import {afterEach,expect,it,vi} from "vitest"
import {executeToolCall,newConfirmGate} from "../engine/agent-loop"
import type {ToolContext} from "../engine/types"
import {jazzBoardTools} from "./board-tools"
const board="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const note="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const command={note_id:note,expected_version:0,value:{count:99}}
const ctx={} as ToolContext
const json=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers:{"Content-Type":"application/json"}})
afterEach(()=>vi.unstubAllGlobals())

it("native model gets the canonical applet state stale rejection with exactly one unmodified request",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json(409,"Canvas version conflict"))
  vi.stubGlobal("fetch",fetch)
  const guard=vi.fn(),tools=jazzBoardTools(board,null,true,guard)
  expect(await executeToolCall("update_applet_state",command,tools,ctx,newConfirmGate())).toEqual(
    {ok:false,error:"tool_rejected",tool:"update_applet_state",message:"VERSION_CONFLICT"})
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/applet-state")
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...command})
  expect(guard).toHaveBeenCalledTimes(1)
})
it("does not relabel unrelated 409, non-JSON, permissions or transport failures",async()=>{
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch)
  const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="update_applet_state")!
  for(const [status,wire] of [[409,"Request ID conflict"],[403,"Canvas version conflict"],[500,"Canvas version conflict"],[503,"Commit outcome unknown"]] as const){
    fetch.mockResolvedValueOnce(json(status,wire))
    await expect(tool.run(command,ctx)).rejects.toMatchObject({name:"JazzAppletStateError",status,code:undefined})
  }
  fetch.mockResolvedValueOnce(new Response("Not JSON",{status:409}))
  await expect(tool.run(command,ctx)).rejects.toMatchObject({status:409,code:undefined})
  fetch.mockResolvedValueOnce(new Response(JSON.stringify({error:"Canvas version conflict",other:true}),{status:409}))
  await expect(tool.run(command,ctx)).rejects.toMatchObject({status:409,code:undefined})
  fetch.mockRejectedValueOnce(Error("Transport failed"))
  await expect(tool.run(command,ctx)).rejects.toThrow("Transport failed")
  expect(fetch).toHaveBeenCalledTimes(7)
})
it("successful state and read-only discovery are unchanged; changed scope sends no request",async()=>{
  const state={board_id:board,note_id:note,version:1,value:{count:99}}
  const fetch=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(state),{status:200}));vi.stubGlobal("fetch",fetch)
  const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="update_applet_state")!
  expect(await tool.run(command,ctx)).toEqual(state)
  expect(jazzBoardTools(board,null,false,()=>{}).some(t=>t.name==="update_applet_state")).toBe(false)
  const denied=jazzBoardTools(board,null,true,()=>{throw Error("Board context changed")}).find(t=>t.name==="update_applet_state")!
  await expect(denied.run(command,ctx)).rejects.toThrow("Board context changed")
  expect(fetch).toHaveBeenCalledTimes(1)
})
