import {z} from "zod";
import {app} from "@patchboard/jazz-schema";
import type {Db} from "jazz-tools";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,canvasEntityIdPattern,jazzCanvasStorageId,projectCanvasEntity} from "../canvas-entity-service.ts";
import {uuidFromHash} from "../canvas-commit-identity.ts";
import {admitScheduleEvent,validSupplement,scheduleFingerprint} from "./schedule-supplement-policy.ts";

const version=z.number().int().positive().max(Number.MAX_SAFE_INTEGER-1);
const patchSchema=z.object({schedule_optional_description:z.union([
  z.string().max(512).refine(validSupplement),z.null()]),content_markdown:z.string().max(16000).optional()}).strict();
const schema=z.object({board_id:z.string().uuid(),entity_id:z.string().regex(canvasEntityIdPattern),expected_version:version,
  request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),config_id:z.string().regex(canvasEntityIdPattern),
  expected_config_version:version,field_patch:patchSchema}).strict();
export type ScheduleSupplementCommand=Readonly<{boardId:string;actorId:string;id:string;expectedVersion:number;requestId:string;
  configId:string;expectedConfigVersion:number;patch:z.infer<typeof patchSchema>;sheetAncestry?:never}>;

/** Only the dedicated authenticated native route supplies the actor; no generic write grant exposes this parser. */
export function parseScheduleSupplementCommand(body:unknown,actorId:string):ScheduleSupplementCommand{
  const p=schema.parse(body); z.string().uuid().parse(actorId);
  return {boardId:p.board_id,actorId,id:p.entity_id,expectedVersion:p.expected_version,requestId:p.request_id,
    configId:p.config_id,expectedConfigVersion:p.expected_config_version,patch:p.field_patch};
}
/** Dedicated namespace in the fingerprint; IDs are allocated by the same native receipt transaction. */
export function scheduleSupplementOperationIdentity(c:ScheduleSupplementCommand){
  if(!schema.safeParse({board_id:c.boardId,entity_id:c.id,expected_version:c.expectedVersion,request_id:c.requestId,
    config_id:c.configId,expected_config_version:c.expectedConfigVersion,field_patch:c.patch}).success||!z.string().uuid().safeParse(c.actorId).success)
    throw new CanvasInvalid("Invalid schedule event command");
  const entityId=jazzCanvasStorageId(c.id),receiptId=uuidFromHash("dim0:canvas-patch:receipt:v1",c.boardId,c.actorId,c.requestId);
  const fingerprint=scheduleFingerprint(c.boardId,entityId,c.expectedVersion,jazzCanvasStorageId(c.configId),
    c.expectedConfigVersion,c.patch.schedule_optional_description,c.patch.content_markdown);
  return {tool:"patch_community_schedule_event" as const,boardId:c.boardId,actorId:c.actorId,entityId,requestId:c.requestId,
    expectedVersion:c.expectedVersion,receiptId,eventId:uuidFromHash("dim0:canvas-patch:event:v1",receiptId),fingerprint,field:"content.markdown" as const};
}

/** Run inside the same serializable transaction as the patch, including receipt replay; editor membership is checked by the caller. */
export async function assertScheduleSupplementScope(tx:Pick<Db,"one"|"all">,c:ScheduleSupplementCommand){
  const board=await tx.one(app.boards.where({id:c.boardId}));
  if(!board||(board.visibility!=null&&board.visibility!=="private"))throw new CanvasPermissionDenied();
  const rows=await tx.all(app.canvasEntities.where({boardId:c.boardId,kind:"node",deleted:false}));
  const admission=admitScheduleEvent(rows.map(projectCanvasEntity),c,c.patch.content_markdown);
  if(admission==="stale")throw new CanvasConflict();
  if(admission!=="ok")throw new CanvasPermissionDenied();
}
