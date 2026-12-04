import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,projectCanvasEntity} from "./canvas-entity-service.ts";

type Visibility="private"|"public";
type BoardRow={id:string;title:string;ownerId:string;visibility?:Visibility;visibilityVersion?:number};
const project=(row:BoardRow)=>({board_id:row.id,visibility:row.visibility==="public"?"public" as const:"private" as const,version:row.visibilityVersion??1});
/** Native session access only. Do not call from MCP, asset/document or membership services. */
async function nativeAccess(tx:Pick<Db,"one">,boardId:string,actorId:string){
  const board=await tx.one(app.boards.where({id:boardId}));
  if(!board)throw new CanvasPermissionDenied();
  const metadata=project(board);
  if(board.ownerId===actorId)return {board,metadata,role:"owner" as const,publicRead:false};
  const member=await tx.one(app.boardMembers.where({boardId,userId:actorId}));
  if(member)return {board,metadata,role:member.role==="editor"||member.role==="admin"?"member" as const:"viewer" as const,publicRead:false};
  if(metadata.visibility!=="public")throw new CanvasPermissionDenied();
  return {board,metadata,role:"viewer" as const,publicRead:true};
}
export async function readBoardVisibility(db:Db,boardId:string,actorId:string){
  const result=await db.serializableTransaction(async tx=>(await nativeAccess(tx,boardId,actorId)).metadata);
  return result.value;
}
/** Owner-only CAS. No automatic membership; no public authorization without
 * an explicit committed setting. A stale command has no write. */
export async function setBoardVisibility(db:Db,boardId:string,actorId:string,visibility:Visibility,expectedVersion:number){
  if(!["private","public"].includes(visibility)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1||expectedVersion>=Number.MAX_SAFE_INTEGER)throw new CanvasInvalid("Invalid visibility command");
  const result=await db.serializableTransaction(async tx=>{
    const row=await tx.one(app.boards.where({id:boardId}));
    if(!row||row.ownerId!==actorId)throw new CanvasPermissionDenied();
    const current=project(row);
    if(current.version!==expectedVersion)throw new CanvasConflict();
    if(current.visibility===visibility)return current;
    const version=current.version+1;
    tx.update(app.boards,row.id,{visibility,visibilityVersion:version});
    return {board_id:row.id,visibility,version};
  });
  await result.wait({timeoutMs:10000});
  return result.value;
}
export async function readNativeBoardContext(db:Db,boardId:string,actorId:string){
  const result=await db.serializableTransaction(async tx=>{
    const {board}=await nativeAccess(tx,boardId,actorId);
    return {board_id:board.id,title:board.title};
  });
  return result.value;
}
/** Read authorization and full live graph in the SAME snapshot. A separate
 * checkAccess/list call could race a visibility transition. Existing MCP
 * descriptor/page/record/stream and asset/document services remain strict. */
export async function readNativeCanvasSnapshot(db:Db,boardId:string,actorId:string){
  const result=await db.serializableTransaction(async tx=>{
    const {board,metadata,role,publicRead}=await nativeAccess(tx,boardId,actorId);
    const rows=await tx.all(app.canvasEntities.where({boardId,deleted:false}));
    return {board_id:boardId,role,visibility:metadata.visibility,visibility_version:metadata.version,title:board.title,public_read:publicRead,entities:rows.map(projectCanvasEntity)};
  });
  return result.value;
}
