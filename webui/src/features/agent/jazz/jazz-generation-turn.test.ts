import {afterEach,describe,expect,it,vi} from "vitest"
import type {ToolContext} from "../engine/types"
import {createJazzGenerationTurn} from "./jazz-generation-turn"
import {jazzBoardTools,formatCanvasInput} from "./board-tools"

const board="00000000-0000-4000-8000-000000000001"
const account="00000000-0000-4000-8000-000000000002"
const generation_id="00000000-0000-4000-8000-000000000003"
const a="00000000-0000-4000-8000-000000000004"
const b="00000000-0000-4000-8000-000000000005"
const begin={generation_id,phase:"begin",entity_ids:[a,b]}
const complete={generation_id,phase:"complete"}
const ctx={} as ToolContext
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}})
afterEach(()=>vi.unstubAllGlobals())

describe("native general generation",()=>{
  it("only exposes writer turn, binds board/account, preserves exact begin/terminal replay",async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(json({active:true,revision:1}))
      .mockResolvedValueOnce(json({active:true,revision:1})).mockResolvedValueOnce(json({active:false,revision:2}))
      .mockResolvedValueOnce(json({active:false,revision:2}))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn()
    const turn=createJazzGenerationTurn(board,account,guard)
    const tools=jazzBoardTools(board,null,true,guard,turn)
    expect(tools.find(t=>t.name==="canvas_generation")).toBe(turn.tool)
    expect(jazzBoardTools(board,null,false,guard,turn).some(t=>t.name==="canvas_generation")).toBe(false)
    expect(turn.tool.parameters.safeParse({...begin,board_id:board}).success).toBe(false)
    expect(turn.tool.parameters.safeParse({...begin,session_id:"fake"}).success).toBe(false)
    expect(await turn.tool.run(begin,ctx)).toEqual({active:true,revision:1})
    expect(await turn.tool.run(begin,ctx)).toEqual({active:true,revision:1})
    expect(await turn.tool.run(complete,ctx)).toEqual({active:false,revision:2})
    expect(await turn.tool.run(complete,ctx)).toEqual({active:false,revision:2})
    expect(await turn.close()).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(4)
    for(const [i,input] of [begin,begin,complete,complete].entries()){
      expect(fetch.mock.calls[i][0]).toBe("/patchboard-private/api/canvas/generation")
      expect(fetch.mock.calls[i][1].headers["X-Expected-Account-Id"]).toBe(account)
      expect(JSON.parse(fetch.mock.calls[i][1].body)).toEqual({board_id:board,...input})
    }
    expect(guard).toHaveBeenCalledTimes(8)
  })
  it("retains an incomplete run for cleanup after a scope change and maps stable failures",async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(json({active:true,revision:1}))
      .mockResolvedValueOnce(json({error:"Invalid canvas payload"},400))
      .mockResolvedValueOnce(json({error:"Canvas version conflict"},409))
      .mockResolvedValueOnce(json({active:false,revision:2}))
    vi.stubGlobal("fetch",fetch)
    let valid=true
    const turn=createJazzGenerationTurn(board,account,()=>{if(!valid)throw Error("changed")})
    await turn.tool.run(begin,ctx)
    expect(await turn.tool.run(complete,ctx)).toEqual({error:"INVALID_ENTITY"})
    expect(await turn.tool.run({...begin,entity_ids:[a]},ctx)).toEqual({error:"VERSION_CONFLICT"})
    valid=false
    await expect(turn.tool.run(complete,ctx)).rejects.toThrow("changed")
    expect(await turn.close()).toBe(true)
    expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({board_id:board,generation_id,phase:"cancel"})
  })
  it("does not cancel another principal after a rejected begin; reports unconfirmed cleanup",async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(json({error:"Canvas version conflict"},409))
      .mockResolvedValueOnce(json({active:true,revision:3})).mockResolvedValueOnce(json({error:"Canvas access denied"},403))
    vi.stubGlobal("fetch",fetch)
    const rejected=createJazzGenerationTurn(board,account,()=>{})
    expect(await rejected.tool.run(begin,ctx)).toEqual({error:"VERSION_CONFLICT"})
    expect(await rejected.close()).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
    const open=createJazzGenerationTurn(board,account,()=>{})
    await open.tool.run(begin,ctx)
    expect(await open.close()).toBe(false)
  })
  it("preserves typed list_order contract and exact format transport",async()=>{
    const receipt={receiptId:"receipt",entities:[{id:a,version:2,updatedBy:account}],replayed:false}
    const fetch=vi.fn().mockResolvedValueOnce(json(receipt))
    vi.stubGlobal("fetch",fetch)
    const cmd={entity_id:a,expected_version:1,request_id:"list-order",patch:{list_order:2}}
    expect(formatCanvasInput.safeParse(cmd).success).toBe(true)
    for(const list_order of [-1,1.5,"2"])expect(formatCanvasInput.safeParse({...cmd,patch:{list_order}}).success).toBe(false)
    const tool=jazzBoardTools(board,null,true,()=>{}).find(t=>t.name==="format_canvas_entity")!
    expect(await tool.run(cmd,ctx)).toEqual(receipt)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...cmd})
  })
})
