import {z} from "zod"
import {defineTool} from "../engine/types"

const entityId=z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i)
export const compatibilityNoteInput=z.object({text:z.string().trim().min(1).max(2000),
  request_id:z.string().trim().min(1).max(128),parent_id:entityId.nullable().optional()}).strict()
const noteReceipt=z.object({board_id:z.string(),note_id:entityId}).strict()
const boardProjection=z.object({board_id:z.string(),title:z.string(),
  notes:z.array(z.object({id:entityId,text:z.string(),x:z.number().finite(),y:z.number().finite(),
    author_id:z.string().nullable(),author_name:z.string()}).strict()).max(50),truncated:z.boolean()}).strict()

async function compatibilityRequest(path:string,body?:Record<string,unknown>){
  const res=await fetch("/patchboard-private/api/"+path,{
    credentials:"include",cache:"no-store",method:body?"POST":"GET",
    ...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{}),
  })
  const value=await res.json().catch(()=>null)
  if(res.ok)return {value}
  const code=value?.error
  const error=res.status===401||res.status===403?(body?"BOARD_WRITE_DENIED":"BOARD_ACCESS_DENIED"):
    res.status===409&&code==="LEGACY_MIGRATION_REQUIRED"?"LEGACY_MIGRATION_REQUIRED":
    res.status===409&&code==="Request ID conflict"?"REQUEST_ID_CONFLICT":
    res.status===409&&code==="Canvas version conflict"?"VERSION_CONFLICT":
    res.status===400?"INVALID_ENTITY":
    res.status===503&&code==="Commit outcome unknown"?"COMMIT_OUTCOME_UNKNOWN: retry same request_id":undefined
  if(error)return {error}
  throw Error("Compatibility request failed with HTTP "+res.status)
}
export function legacyReadBoardTool(boardId:string,checkScope:()=>void){
  return defineTool({
    name:"read_board",
    description:"Legacy bounded board-wide projection of up to 50 ordinary Markdown notes, including committed text, position and known original author. For full entities, folders, documents, links and runtime state use list_canvas_entities/get_canvas_entity. If truncated, use the canonical paginated inventory.",
    parameters:z.object({}).strict(),
    run:async()=>{
      checkScope()
      const result=await compatibilityRequest("board?board_id="+encodeURIComponent(boardId))
      checkScope()
      if(result.error)return {error:result.error}
      const board=boardProjection.parse(result.value)
      if(board.board_id!==boardId)throw Error("Board scope changed")
      return board
    },
  })
}
export function legacyCreateNoteTool(boardId:string,workingFolder:()=>string|null,checkScope:()=>void){
  return defineTool({
    name:"create_note",
    description:"Legacy simple text note creation using the canonical Jazz note path and original grid defaults. Stable request_id replays the original note ID. Omit parent_id for the working folder, or null for root. Prefer write_note for explicit title/type/coordinates.",
    parameters:compatibilityNoteInput,
    run:async input=>{
      checkScope()
      const result=await compatibilityRequest("note",{board_id:boardId,...input,parent_id:input.parent_id===undefined?workingFolder():input.parent_id})
      checkScope()
      if(result.error)return {error:result.error}
      const receipt=noteReceipt.parse(result.value)
      if(receipt.board_id!==boardId)throw Error("Board scope changed")
      return receipt
    },
  })
}
