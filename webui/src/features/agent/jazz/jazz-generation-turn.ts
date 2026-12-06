import {z} from "zod"
import {defineTool} from "../engine/types"

const entityId=z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i)
export const jazzGenerationInput=z.object({
  generation_id:z.string().uuid(),
  phase:z.enum(["begin","complete","cancel"]),
  entity_ids:z.array(entityId).min(1).max(500).optional(),
}).strict()
type Input=z.infer<typeof jazzGenerationInput>
const statusSchema=z.object({active:z.boolean(),revision:z.number().int().nonnegative()}).strict()
type Status=z.infer<typeof statusSchema>
type Outcome=Status|{error:string}

async function change(boardId:string,accountId:string,input:Input,timeout=10000):Promise<Outcome>{
  const response=await fetch("/patchboard-private/api/canvas/generation",{
    method:"POST",credentials:"include",cache:"no-store",
    headers:{"Content-Type":"application/json","X-Expected-Account-Id":accountId},
    body:JSON.stringify({board_id:boardId,...input}),signal:AbortSignal.timeout(timeout),
  })
  if(response.ok)return statusSchema.parse(await response.json())
  const body=await response.json().catch(()=>null) as {error?:string}|null
  const error=response.status===403||response.status===401?"BOARD_ACCESS_DENIED":
    response.status===400&&(body?.error==="Invalid canvas payload"||body?.error==="Invalid input")?"INVALID_ENTITY":
    response.status===409&&body?.error==="Canvas version conflict"?"VERSION_CONFLICT":undefined
  if(error)return {error}
  // Do not fabricate a terminal outcome after an uncertain network/server error.
  throw Error("Generation outcome unknown; retry the same generation_id")
}

/** One native board turn. The server owns the shared lifecycle and binds it
 * to the authenticated session; the model never supplies a board or principal.
 * Cleanup may release only markers acknowledged/possibly begun by this turn.
 * It cannot delete entities, acquire another board, or impersonate a session. */
export function createJazzGenerationTurn(boardId:string,accountId:string,checkScope:()=>void){
  const open=new Set<string>()
  let closed=false
  const tool=defineTool({
    name:"canvas_generation",
    description:"For general multi-entity generation, begin with a fresh generation_id and all intended entity IDs, then await typed Jazz creates and complete with the same ID. Cancel abandoned work; cancellation releases the presentation barrier, never rolls back committed entities. Retry the identical begin manifest or terminal phase after uncertain outcomes. Prefer atomic create_answer_diagram for supported diagrams. Finish or cancel before ending this turn.",
    parameters:jazzGenerationInput,
    run:async input=>{
      checkScope()
      if(closed)return {error:"VERSION_CONFLICT"}
      const alreadyOpen=open.has(input.generation_id)
      if(input.phase==="begin")open.add(input.generation_id)
      const result=await change(boardId,accountId,input)
      if("error" in result){
        if(input.phase==="begin"&&!alreadyOpen)open.delete(input.generation_id)
      }else if(input.phase!=="begin")open.delete(input.generation_id)
      checkScope()
      return result
    },
  })
  async function close():Promise<boolean>{
    closed=true
    const ids=[...open];open.clear()
    // Cleanup is intentionally independent of the now-invalid UI layer guard.
    // The original board/account header and server-owned session/role fence
    // prevent cancellation under a switched identity. Failure is bounded by
    // the server generation expiry; never claim an unacknowledged cancel.
    const results=await Promise.all(ids.map(async generation_id=>{
      try{
        const result=await change(boardId,accountId,{generation_id,phase:"cancel"},4000)
        return !("error" in result)&&!result.active
      }catch{return false}
    }))
    return results.every(Boolean)
  }
  return {tool,close}
}
export type JazzGenerationTurn=ReturnType<typeof createJazzGenerationTurn>
