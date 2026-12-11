/** #268/#57: strictly read-only, opt-in private prototype MCP tools.
 * This module is deliberately independent of Mac/Python executor availability.
 * Never grant a new scope, expose a public URL, or publish/run an analyzer here. */
import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import type {Db} from "jazz-tools";
import {isAbsolute} from "node:path";
import {z} from "zod";
import {CanvasInvalid,CanvasPermissionDenied} from "./canvas-entity-service.ts";
import {createPrototypeAnalyzerStore} from "./portable-analyzer-results.ts";
const uuid=z.string().uuid();
const error=(message:string)=>({isError:true as const,content:[{type:"text" as const,text:message}]});
const output=(value:unknown)=>({content:[{type:"text" as const,text:JSON.stringify(value)}]});
const failure=(e:unknown)=>error(e instanceof CanvasPermissionDenied?"BOARD_ACCESS_DENIED":
 e instanceof CanvasInvalid||e instanceof z.ZodError?"INVALID_REPORT_REQUEST":"ANALYZER_READ_FAILED");

/** Read is enabled only on the already-approved prototype board and private
 * loopback store, not on all boards or in production. No runtime is required. */
export function prototypeAnalyzerReadBoard(origin:string,root:string){
 const board=process.env.DIM0_268_PORTABLE_BOARD_ID;
 if(process.env.DIM0_268_PORTABLE_ENABLE!=="1"||process.env.PATCHBOARD_PRIVATE_DEV!=="1"||
    !isAbsolute(root)||process.env.DIM0_268_PORTABLE_STORE!==root||!uuid.safeParse(board).success)return null;
 try{const u=new URL(origin);
  if(u.origin!==origin||u.protocol!=="http:"||!["localhost","127.0.0.1"].includes(u.hostname))return null;
 }catch{return null;}
 return board!;
}
export function registerPrivateAnalyzerRead(mcp:McpServer,db:Db,context:{
 boardId:string;actorId:string;canRead:()=>boolean;admitted:()=>boolean;origin:string;root:string;
}){
 const configured=prototypeAnalyzerReadBoard(context.origin,context.root);
 if(!configured||configured!==context.boardId||!context.canRead())return;
 const store=createPrototypeAnalyzerStore(db,configured);
 const gate=(board:string)=>{
  if(!context.canRead())return error("INSUFFICIENT_SCOPE: board:read required");
  if(!context.admitted())return error("GRANT_ADMISSION_EXPIRED_OR_INVALID");
  if(board!==context.boardId)return error("BOARD_ACCESS_DENIED");
  return null;
 };
 mcp.registerTool("get_portable_analyzer_run",{
  description:"Read one existing completed Portable Pipeline prototype run and its three report IDs, MIME types, byte lengths and SHA-256 digests on the approved board. Requires current board membership and board:read. Does not execute or mutate.",
  annotations:{readOnlyHint:true,destructiveHint:false},
  inputSchema:z.object({board_id:uuid,run_id:uuid}).strict(),
 },async({board_id,run_id})=>{
  const denied=gate(board_id);if(denied)return denied;
  try{const result=await store.getRun(context.actorId,run_id);
   return gate(board_id)??output(result);
  }catch(e){return failure(e);}
 });
 mcp.registerTool("read_portable_analyzer_report_chunk",{
  description:"Read at most 16384 original bytes of an immutable report as inert base64 JSON. Use report ID and full SHA-256 from get_portable_analyzer_run. Begin offset 0; continue with next_offset until null; concatenate decoded bytes and verify sha256/byte_length. HTML is data, never active markup. Requires board:read and current membership; does not execute or mutate.",
  annotations:{readOnlyHint:true,destructiveHint:false},
  inputSchema:z.object({board_id:uuid,run_id:uuid,artifact_id:uuid,offset:z.number().int().min(0).max(16*1024*1024-1),length:z.number().int().min(1).max(16*1024)}).strict(),
 },async({board_id,run_id,artifact_id,offset,length})=>{
  const denied=gate(board_id);if(denied)return denied;
  try{const result=await store.readReportChunk(context.actorId,run_id,artifact_id,offset,length);
   return gate(board_id)??output(result);
  }catch(e){return failure(e);}
 });
}
