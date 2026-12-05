import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import type {Db} from "jazz-tools";
import {z} from "zod";
import {canvasEntityIdPattern,createCanvasEntity,updateCanvasEntity,type CanvasPayload} from "./canvas-entity-service.ts";
import {observePreparedMcpWrite,type ExternalMcpActivityTracker} from "./external-mcp-activity.ts";
import type {McpLeaseOperation} from "./account-adapters/grant-write-drain.ts";

type CanvasReply={content:{type:"text";text:string}[];isError?:true};
type CanvasWriteContext={
  db:Db;actorId:string;boardId:string;admitted:()=>boolean;
  withWriteLease:(action:()=>Promise<CanvasReply>,requestId?:string,operation?:McpLeaseOperation)=>Promise<CanvasReply>;
  output:(value:unknown)=>CanvasReply;errorText:(message:string)=>CanvasReply;canvasFailure:(error:unknown)=>CanvasReply;
  activity:ExternalMcpActivityTracker|undefined;
};
const boardId=z.string().uuid();
const canvasId=z.string().regex(canvasEntityIdPattern);
const canvasEntity=z.record(z.string(),z.unknown()).transform((value):CanvasPayload=>value as CanvasPayload);

/** Internal registration only. The caller retains the original verified
 * request, scopes, grant and durable lease gate; no new entry point. */
export function registerPrivateCreateCanvasEntity(mcpServer:McpServer,context:CanvasWriteContext){
  const {db,actorId,admitted,withWriteLease,output,errorText,canvasFailure,activity}=context;
  mcpServer.registerTool("create_canvas_entity", {
    description: "Create a Dim0 note/document/applet/folder or link. JSON must include UUID id and graphUid equal to the OAuth-granted board. For multiple generated entities, bracket calls with canvas_generation begin and complete.",
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: z.object({
      board_id: boardId, kind: z.enum(["node", "link"]), payload: canvasEntity,
    }).strict(),
  }, async ({ board_id, kind, payload }) => withWriteLease(async()=>{
    if (!admitted()) return errorText("GRANT_ADMISSION_EXPIRED_OR_INVALID");
    if (board_id !== context.boardId) return errorText("BOARD_ACCESS_DENIED");
    try {
      const entity = await observePreparedMcpWrite(activity,board_id,"create_canvas_entity",prepared=>
        createCanvasEntity(db, { boardId: board_id, actorId, kind, payload },prepared));
      return output({ id: entity.id, board_id, version: entity.version });
    } catch (error) { return canvasFailure(error); }
  },undefined,{tool:"create_canvas_entity"}));

}
export function registerPrivateUpdateCanvasEntity(mcpServer:McpServer,context:CanvasWriteContext){
  const {db,actorId,admitted,withWriteLease,output,errorText,canvasFailure,activity}=context;
  mcpServer.registerTool("update_canvas_entity", {
    description: "Replace a Dim0 node/link payload with a version check; always read first. Parent changes must use move_canvas_entities; folder type cannot be converted.",
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: z.object({
      board_id: boardId, entity_id: canvasId,
      expected_version: z.number().int().positive(), payload: canvasEntity,
    }).strict(),
  }, async ({ board_id, entity_id, expected_version, payload }) => withWriteLease(async()=>{
    if (!admitted()) return errorText("GRANT_ADMISSION_EXPIRED_OR_INVALID");
    if (board_id !== context.boardId) return errorText("BOARD_ACCESS_DENIED");
    try {
      const entity = await observePreparedMcpWrite(activity,board_id,"update_canvas_entity",prepared=>
        updateCanvasEntity(db, {
        boardId: board_id, actorId, id: entity_id,
        expectedVersion: expected_version, payload,
      },prepared));
      return output({ id: entity.id, board_id, version: entity.version });
    } catch (error) { return canvasFailure(error); }
  },undefined,{tool:"update_canvas_entity"}));

}
