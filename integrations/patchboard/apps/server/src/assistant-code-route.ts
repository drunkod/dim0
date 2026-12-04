import {z} from "zod";
import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {checkAccess,CanvasPermissionDenied} from "./canvas-entity-service.ts";
import {codeInput,codeServiceCapabilities,runConfiguredCode,CodeServiceError} from "./assistant-code-service.ts";

const uuid=z.string().uuid();
const version=z.string().regex(/^[1-9][0-9]{0,15}$/).transform(Number).refine(Number.isSafeInteger);
const headers={"cache-control":"no-store","referrer-policy":"no-referrer"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
type Services={capabilities:typeof codeServiceCapabilities;run:typeof runConfiguredCode};
const configured:Services={capabilities:codeServiceCapabilities,run:runConfiguredCode};

/** Called only after Better Auth verifies the session and maps its subject to
 * accountId. The optional test port is not exposed over HTTP. Global computation
 * never uses a board as a substitute for private conversation authorization. */
export async function assistantCodeRequest(request:Request,db:Db,accountId:string,services:Services=configured):Promise<Response>{
  const url=new URL(request.url),path=url.pathname,params=url.searchParams;
  try{
    if(uuid.parse(params.get("expected_account_id"))!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
    const global=params.get("scope")==="global";
    if(params.has("scope")&&!global)return json({error:"INVALID_SCOPE"},400);
    if(global&&params.has("board_id"))return json({error:"INVALID_SCOPE"},400);
    if(!global){
      const boardId=uuid.parse(params.get("board_id"));
      await checkAccess(db,boardId,accountId,false);
    }
    if(path.endsWith("/capabilities")&&request.method==="GET"){
      if(global&&(params.has("thread_id")||params.has("expected_version")))return json({error:"INVALID_SCOPE"},400);
      return json(services.capabilities());
    }
    if(!path.endsWith("/run")||request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
    if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
    if(Number(request.headers.get("content-length")||0)>262144)return json({error:"Invalid input"},400);
    const raw=await request.text();
    if(Buffer.byteLength(raw,"utf8")>262144)return json({error:"Invalid input"},400);
    const input=codeInput.parse(JSON.parse(raw));
    const byokKey=z.string().trim().min(1).max(4096).optional().parse(request.headers.get("X-Provider-Key")??undefined);
    if(global){
      const threadId=uuid.parse(params.get("thread_id")),expectedVersion=version.parse(params.get("expected_version"));
      // Check the authoritative row immediately before provider admission, not
      // the browser's attachment or a mutable selected-conversation reference.
      const current=await db.one(app.assistantChatThreads.where({id:threadId}));
      if(!current||current.accountId!==accountId||current.scopeKey!=="global"||current.deleted)return json({error:"THREAD_NOT_FOUND"},404);
      if(current.version!==expectedVersion)return json({error:"STALE_STATE"},409);
    }
    return json(await services.run(input,{...(byokKey?{byokKey}:{}),signal:request.signal}));
  }catch(error){
    if(error instanceof CodeServiceError)return json({error:error.message},error.status);
    if(error instanceof z.ZodError||error instanceof SyntaxError)return json({error:"Invalid input"},400);
    if(error instanceof CanvasPermissionDenied)return json({error:"Canvas access denied"},403);
    throw error;
  }
}
