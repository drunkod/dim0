import {afterEach,describe,expect,it,vi} from "vitest"
import {jazzBoardTools} from "./board-tools"
import {createCodeSandboxInput,codeLanguageInput} from "./artifact-tool-schemas"
import {LANGUAGE_OPTIONS} from "@/lib/shiki"
import type {ToolContext} from "../engine/types"
const board="00000000-0000-4000-8000-000000000001"
const folder="00000000-0000-4000-8000-000000000002"
const id="00000000-0000-4000-8000-000000000003"
const ctx={} as ToolContext
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}})
afterEach(()=>vi.unstubAllGlobals())
describe("typed raw outcomes",()=>{
  it("uses the original language list and a receipt-backed board/folder-scoped Code Sandbox create",async()=>{
    expect(codeLanguageInput.options).toEqual(LANGUAGE_OPTIONS.map(option=>option.value))
    const receipt={receiptId:id,entities:[{id,version:1,updatedBy:id}],replayed:false}
    const fetch=vi.fn().mockResolvedValueOnce(json(receipt)).mockResolvedValueOnce(json({...receipt,replayed:true})).mockResolvedValueOnce(json({error:"CODE_SANDBOX_LIMIT_REACHED"},409))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn(),tools=jazzBoardTools(board,folder,true,guard)
    const create=tools.find(t=>t.name==="create_code_sandbox")!
    const cmd={id,title:"Code",source:"print(1)\n",x:3,y:7,request_id:"code"}
    expect(create.parameters.safeParse({...cmd,board_id:board}).success).toBe(false)
    expect(createCodeSandboxInput.parse(cmd).language).toBe("python")
    expect(await create.run(createCodeSandboxInput.parse(cmd),ctx)).toEqual(receipt)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,...cmd,language:"python",parent_id:folder})
    expect(await create.run(createCodeSandboxInput.parse({...cmd,parent_id:folder}),ctx)).toEqual({...receipt,replayed:true})
    expect(await create.run(createCodeSandboxInput.parse({...cmd,id:folder}),ctx)).toEqual({error:"CODE_SANDBOX_LIMIT_REACHED"})
    expect(guard).toHaveBeenCalledTimes(6)
    expect(jazzBoardTools(board,null,false,guard).some(t=>t.name==="create_code_sandbox")).toBe(false)
  })
  it("keeps mini-app creation frozen and uses only the existing-source patch",async()=>{
    const receipt={id,version:2,payload:{},receiptId:id,eventId:id,previousVersion:1,replayed:false}
    const fetch=vi.fn().mockResolvedValueOnce(json(receipt)).mockResolvedValueOnce(json({error:"MINI_APP_SOURCE_INVALID",detail:"Invalid source"},400))
    vi.stubGlobal("fetch",fetch)
    const guard=vi.fn(),tools=jazzBoardTools(board,null,true,guard)
    const edit=tools.find(t=>t.name==="edit_note")!
    const cmd={entity_id:id,expected_version:1,request_id:"mini",mini_app_source:"function Widget(){return <div/>}"}
    expect(edit.parameters.safeParse(cmd).success).toBe(true)
    for(const mix of [{title:"mixed"},{markdown:"mixed"},{applet_source:"mixed"},{widget_source:"mixed"}])
      expect(edit.parameters.safeParse({...cmd,...mix}).success).toBe(false)
    expect(await edit.run(cmd,ctx)).toEqual(receipt)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,entity_id:id,expected_version:1,request_id:"mini",field_patch:{mini_app_source:cmd.mini_app_source}})
    expect(await edit.run(cmd,ctx)).toEqual({error:"MINI_APP_SOURCE_INVALID: Invalid source"})
    expect(guard).toHaveBeenCalledTimes(4)
    expect(tools.find(t=>t.name==="write_note")!.parameters.safeParse({id,title:"Frozen",markdown:"source",x:0,y:0,note_type:"mini-app"}).success).toBe(false)
  })
})
