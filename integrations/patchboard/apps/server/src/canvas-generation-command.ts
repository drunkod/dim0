import type {DatabaseSync} from "node:sqlite";
import type {Db} from "jazz-tools";
import {z} from "zod";
import {canvasEntityIdPattern,CanvasInvalid,checkAccess,jazzCanvasStorageId,listCanvasEntities} from "./canvas-entity-service.ts";
import {changeCanvasGeneration,type CanvasGenerationOwner} from "./canvas-generation.ts";

/** Exact transport manifest, identical for native and OAuth adapters. */
export const canvasGenerationInput=z.object({
  generation_id:z.string().uuid(),
  phase:z.enum(["begin","complete","cancel"]),
  entity_ids:z.array(z.string().regex(canvasEntityIdPattern)).min(1).max(500).optional(),
}).strict();

/** The coordination marker is not a business write or an atomic entity batch.
 * All created entities use existing typed/raw Jazz commands. Completion is
 * authorized against the current board and the exact canonical live IDs. */
export async function applyCanvasGeneration(db:Db,sql:DatabaseSync,boardId:string,actorId:string,
  owner:CanvasGenerationOwner,raw:z.infer<typeof canvasGenerationInput>,beforeTransition:()=>void=()=>{}){
  const input=canvasGenerationInput.parse(raw);
  if((input.phase==="begin")!==(input.entity_ids!==undefined))
    throw new CanvasInvalid("Only begin accepts a manifest");
  if(input.entity_ids&&new Set(input.entity_ids.map(jazzCanvasStorageId)).size!==input.entity_ids.length)
    throw new CanvasInvalid("A generation needs a unique entity manifest");
  await checkAccess(db,boardId,actorId,true);
  const presentIds=input.phase==="complete"
    ?new Set((await listCanvasEntities(db,boardId,actorId)).map(entity=>entity.id))
    :undefined;
  await checkAccess(db,boardId,actorId,true);
  beforeTransition();
  return changeCanvasGeneration(sql,{boardId,...owner,generationId:input.generation_id,phase:input.phase,
    ...(input.entity_ids?{entityIds:input.entity_ids}:{}),...(presentIds?{presentIds}:{})});
}
