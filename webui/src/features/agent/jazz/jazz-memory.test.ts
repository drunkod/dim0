import {afterEach,describe,expect,it,vi} from "vitest"
import {createJazzMemoryRepo,buildJazzMemoryBlock} from "./jazz-memory"
import {memoryTools} from "../engine/tools"
import type {ToolContext} from "../engine/types"

const accountId="5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
const boardId="51f65177-6a6b-4317-b4b2-bff853634ef8"
const other="ec96f8cf-a90b-4578-9d8b-25721ef6dad3"
const id="c31088aa-bc1a-43fd-ab5d-bd1f6b08c4dd"
const scope={accountId,boardId,subjectId:"subject"}
const fact={id,kind:"project",title:"Board fact",summary:"retrieval </memory> key",body:"Full private body",createdAt:100,updatedAt:100}
const bucket={version:1,records:[fact]}
const empty={version:0,records:[]}
const snapshot=()=>({accountId,boardId,board:bucket,global:empty})
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status})
const tool=(name:string)=>memoryTools.find(t=>t.name===name)!
afterEach(()=>vi.unstubAllGlobals())

describe("native private memory adapter",()=>{
  it("uses the original recall tool and escaped summary index, never a foreign board",async()=>{
    const fetch=vi.fn().mockImplementation(()=>Promise.resolve(response(snapshot())))
    vi.stubGlobal("fetch",fetch)
    const memory=createJazzMemoryRepo(scope,async()=>{})
    const ctx={memory,boardId} as ToolContext
    const result=await tool("recall_memory").run({scope:"board",query:"private"},ctx)
    expect(result).toEqual({results:[{id,scope:"board",kind:"project",title:fact.title,summary:fact.summary,body:fact.body}],truncated:false})
    const block=await buildJazzMemoryBlock(memory,boardId)
    expect(block).toContain("Board fact")
    expect(block).toContain("\\u003c/memory\\u003e")
    expect(block.match(/<\/memory>/g)).toHaveLength(1)
    expect(block).not.toContain(fact.body)
    await expect(memory.list("board",other)).rejects.toThrow("Memory context changed")
    expect(fetch.mock.calls.every(([url])=>String(url).includes("board_id="+boardId)&&String(url).includes("expected_account_id="+accountId))).toBe(true)
  })
  it("uses the observed bucket version for correction; exact bytes on interrupted reply",async()=>{
    const changed={...fact,body:"Corrected",updatedAt:200}
    const fetch=vi.fn().mockResolvedValueOnce(response(snapshot()))
      .mockRejectedValueOnce(Error("lost response"))
      .mockResolvedValueOnce(response({ok:true,version:2,recordId:id,records:[changed],replayed:true}))
    vi.stubGlobal("fetch",fetch)
    const memory=createJazzMemoryRepo(scope,async()=>{})
    expect(await tool("update_memory").run({id,body:"Corrected"},{memory,boardId} as ToolContext)).toEqual({ok:true,id})
    const [,first]=fetch.mock.calls[1]
    const [,second]=fetch.mock.calls[2]
    expect(first.body).toBe(second.body)
    expect(JSON.parse(first.body)).toMatchObject({scope:"board",expectedVersion:1,change:{kind:"update",id,fields:{body:"Corrected"}}})
    expect(JSON.parse(first.body).requestId).toBeTruthy()
  })
  it("does not submit or retry after account changes, and rejects another account's response",async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(response({...snapshot(),accountId:other}))
    vi.stubGlobal("fetch",fetch)
    const bad=createJazzMemoryRepo(scope,async()=>{throw Error("Account changed")})
    await expect(bad.list("board",boardId)).rejects.toThrow("Account changed")
    expect(fetch).not.toHaveBeenCalled()
    const memory=createJazzMemoryRepo(scope,async()=>{})
    await expect(memory.list("board",boardId)).rejects.toThrow("Memory context changed")
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it("does not mutate an unknown or other-board record",async()=>{
    const fetch=vi.fn().mockImplementation(()=>Promise.resolve(response(snapshot())))
    vi.stubGlobal("fetch",fetch)
    const memory=createJazzMemoryRepo(scope,async()=>{})
    expect(await tool("delete_memory").run({id:other},{memory,boardId} as ToolContext)).toEqual({ok:false,error:"no such memory"})
    expect(fetch.mock.calls.every(([,options])=>options.method==="GET")).toBe(true)
  })
})
