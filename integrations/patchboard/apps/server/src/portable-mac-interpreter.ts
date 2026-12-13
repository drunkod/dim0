/** Local #268 demo only. Never executes supplied source code; only the two fixed upstream modes.
 * Jazz is the sole durable result authority. Files under runs/ are transient handoff bytes. */
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {randomUUID,createHash} from "node:crypto";
import {open,lstat,rm} from "node:fs/promises";
import {constants} from "node:fs";
import {join,isAbsolute} from "node:path";
import {fileURLToPath} from "node:url";
import {z} from "zod";
import type {Db} from "jazz-tools";
import {CanvasPermissionDenied,CanvasConflict,canvasBoardRole,getCanvasEntity,isCanvasSheet} from "./canvas-entity-service.ts";
import {patchCanvasMarkdown} from "./canvas-versioned-patch.ts";
import {assertAnalyzerAccess,createPrototypeAnalyzerStore} from "./portable-analyzer-results.ts";
import {beginRestrictedAnalyzerDispatch} from "./portable-dispatch-window.ts";
const root=process.env.DIM0_268_PORTABLE_ROOT??"",board=process.env.DIM0_268_PORTABLE_BOARD_ID??"",sheet=process.env.DIM0_268_PORTABLE_SHEET_ID??"",origin=process.env.PATCHBOARD_PRIVATE_ORIGIN??"";
const python=process.env.DIM0_268_PORTABLE_PYTHON??"",store=process.env.DIM0_268_PORTABLE_STORE??"",manifestSha=process.env.DIM0_268_PORTABLE_MANIFEST_SHA256??"";
const runner=fileURLToPath(new URL("../scripts/portable-mac-runner.py",import.meta.url));
const route="/patchboard-private/api/assistant-code/";
const filenames=["impact.json","impact-report.html","impact-details.json"] as const;
const command=z.object({language:z.literal("python"),code:z.enum(['portable_pipeline("demo")','portable_pipeline("run")'])}).strict();
const uuid=z.string().uuid();
const runUUID=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const reportSchema=z.object({sha256:z.string().regex(/^[a-f0-9]{64}$/),bytes:z.number().int().positive().max(16*1024*1024)}).strict();
const resultSchema=z.object({run_id:runUUID,mode:z.enum(["demo","run"]),reports:z.object({"impact.json":reportSchema,"impact-report.html":reportSchema,"impact-details.json":reportSchema}).strict(),stdout:z.string().max(1000),duration_ms:z.number().int().nonnegative()}).strict();
type Result=z.infer<typeof resultSchema>;
type Mode=Result["mode"];
type Completed=NonNullable<Awaited<ReturnType<ReturnType<typeof createPrototypeAnalyzerStore>["findCompleted"]>>>;
type Ticket={account:string;requestId:string;mode:Mode;expires:number};
const tickets=new Map<string,Ticket>();let active=false;
const safeHeaders={"cache-control":"no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:safeHeaders});
const enabled=()=>{
 try{const u=new URL(origin);return process.platform==="darwin"&&process.env.DIM0_268_PORTABLE_ENABLE==="1"&&process.env.PATCHBOARD_PRIVATE_DEV==="1"&&u.origin===origin&&u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname)&&uuid.safeParse(board).success&&uuid.safeParse(sheet).success&&isAbsolute(root)&&isAbsolute(python)&&isAbsolute(store)&&root!==store&&process.env.PATCHBOARD_PRIVATE_ROOT===store&&/^[a-f0-9]{64}$/.test(manifestSha);}catch{return false;}
};
// The opt-in restricted candidate shares the private demo's fixed executor only.
const publishAccess=()=>process.env.DIM0_269_RESTRICTED_ANALYZER===undefined?"read":"editor";
const admit=(db:Db,account:string)=>assertAnalyzerAccess(db,board,account,publishAccess());
export const portableMacRoute=(request:Request)=>{
 if(!enabled())return false;
 const u=new URL(request.url);return u.pathname===route+"authorize"||u.pathname===route+"report"||((u.pathname===route+"capabilities"||u.pathname===route+"run")&&u.searchParams.get("board_id")===board);
};
const reportUrl=(runId:string,name:string)=>origin+route+"report?"+new URLSearchParams({board_id:board,run_id:runId,name});
const outputPath=(id:string)=>join(root,"runs",runUUID.parse(id));
const reportLinks=(r:Completed)=>r.artifacts.map(a=>({...a,url:reportUrl(r.runId,a.name)}));
const modeName=(mode:string)=>mode==="demo"?"Demo":"Prepared";
const provenance=(mode:Mode)=>({mode,analyzerVersion:"0.1" as const,analyzerSha256:"a8c8f87d47bc078357f31e4504ed628b80fc189828a89329ca3a341fcdb39fbd",sourceCommit:"dc63c2a00199b90820018b5ba90b00961004a02a",...(mode==="run"?{preparedManifestSha256:manifestSha}:{})});
async function capture(r:Result){
 const dir=join(outputPath(r.run_id),"input");
 for(const p of [join(root,"runs"),outputPath(r.run_id),dir]){
  const info=await lstat(p);if(!info.isDirectory()||info.isSymbolicLink())throw Error("invalid staged directory");
 }
 const files=[];
 for(const name of filenames){
  const expected=r.reports[name];
  const fd=await open(join(dir,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
   const before=await fd.stat();
   if(!before.isFile()||before.size!==expected.bytes)throw Error("invalid staged report");
   const bytes=Buffer.alloc(expected.bytes+1);let offset=0;
   while(offset<bytes.length){
    const read=await fd.read(bytes,offset,bytes.length-offset,offset);
    if(!read.bytesRead)break;offset+=read.bytesRead;
   }
   const after=await fd.stat();
   if(offset!==expected.bytes||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)throw Error("staged report changed");
   const original=bytes.subarray(0,offset);
   if(createHash("sha256").update(original).digest("hex")!==expected.sha256)throw Error("staged report checksum mismatch");
   files.push({name,sha256:expected.sha256,bytes:original});
  }finally{await fd.close();}
 }
 return files;
}
async function setSheet(db:Db,account:string,r:Completed){
 if(await canvasBoardRole(db,board,account)==="viewer")return "viewer-read-only";
 const existing=await getCanvasEntity(db,board,account,sheet);
 if(!existing||!isCanvasSheet(existing.kind,existing.payload))return "status-sheet-unavailable";
 const content=existing.payload.content;
 const current=content&&typeof content==="object"&&!Array.isArray(content)&&typeof content.markdown==="string"?content.markdown:"";
 const block=["## "+modeName(r.mode)+" — SUCCESS", "Run: "+r.runId, ...(r.mode==="run"?["Synthetic Prepared input: exact upstream Demo-generated fixture, not verified against the inaccessible cloud Prepared fixture."]:[]), ...reportLinks(r).map(a=>"- ["+a.name+"]("+a.url+") — "+a.bytes+" bytes, SHA-256 "+a.sha256)].join("\n\n");
 const header="# Portable Pipeline 0.1 — Mac Code Interpreter\n\nOriginal upstream Python sources; fixed commands only; explicit per-run consent. 38 original mock cards remain separate from real analyzer execution.\n\n";
 const previous=current.split(/(?=^## (?:Demo|Prepared) — SUCCESS$)/m).slice(1).filter(part=>!part.startsWith("## "+modeName(r.mode)+" — SUCCESS")).map(part=>part.trim());
 const markdown=header+[...previous,block].join("\n\n");
 try{await patchCanvasMarkdown(db,{boardId:board,actorId:account,id:sheet,expectedVersion:existing.version,requestId:r.runId,patch:{content_markdown:markdown}});return "updated";}
 catch{return "not-updated-reconcile";}
}
function success(r:Completed,sheetStatus:string,duration:number,replayed:boolean){
 return json({status:"success",stdout:JSON.stringify({run_id:r.runId,request_id:r.requestId,execution_id:r.executionId,mode:modeName(r.mode),reports:reportLinks(r),sheet_status:sheetStatus,replayed,prepared_reference:r.mode==="run"?"upstream Demo-generated synthetic fixture; cloud Prepared fixture unavailable":null}),stderr:"",duration_ms:duration});
}
async function replay(db:Db,account:string,r:Completed){
 // Never repeat the optional shared Sheet write on a confirmed request.
 await admit(db,account);
 return success(r,await canvasBoardRole(db,board,account)==="viewer"?"viewer-read-only":"not-updated-reconcile",0,true);
}
export async function portableMacRequest(request:Request,db:Db,account:string):Promise<Response>{
 const u=new URL(request.url),p=u.searchParams,path=u.pathname;
 try{
  if(!enabled()||u.origin!==origin||p.get("board_id")!==board||p.has("scope"))return json({error:"BOARD_SCOPE_DENIED"},403);
  const access=publishAccess();
  const repository=createPrototypeAnalyzerStore(db,board,access);
  if(path===route+"report"){
   if(request.method!=="GET")return json({error:"METHOD_NOT_ALLOWED"},405);
   const rid=uuid.parse(p.get("run_id")),name=z.enum(filenames).parse(p.get("name"));
   const result=await repository.download(account,rid,name);
   result.headers.set("referrer-policy","no-referrer");
   return result;
  }
  await admit(db,account);
  if(uuid.parse(p.get("expected_account_id"))!==account)return json({error:"ACCOUNT_CHANGED"},403);
  if(path===route+"capabilities"&&request.method==="GET")return json({managed:true,byok:false});
  if(request.method!=="POST"||![route+"authorize",route+"run"].includes(path))return json({error:"METHOD_NOT_ALLOWED"},405);
  if(request.headers.get("origin")!==origin||request.headers.has("x-provider-key"))return json({error:"ORIGIN_OR_PROVIDER_DENIED"},403);
  if(Number(request.headers.get("content-length")||0)>512)return json({error:"FIXED_ANALYZER_ONLY"},400);
  const raw=await request.text();if(Buffer.byteLength(raw)>512)return json({error:"FIXED_ANALYZER_ONLY"},400);
  const input=command.parse(JSON.parse(raw)),mode=input.code==='portable_pipeline("demo")'?"demo":"run",requestId=runUUID.parse(request.headers.get("x-run-id"));
  const expected=provenance(mode);
  const prior=await repository.findCompleted(account,requestId,expected);
  if(path===route+"authorize"){
   for(const [key,t] of tickets)if(t.expires<Date.now())tickets.delete(key);
   if(tickets.size>=64)return json({error:"BUSY"},429);
   if([...tickets.values()].some(t=>t.account===account&&t.requestId===requestId))return json({error:"RUN_ALREADY_AUTHORIZED"},409);
   const ticket=randomUUID();tickets.set(ticket,{account,requestId,mode,expires:Date.now()+60_000});return json({ticket});
  }
  const token=request.headers.get("x-portable-consent")??"",t=tickets.get(token);
  const matching=!!t&&t.account===account&&t.requestId===requestId&&t.mode===mode&&t.expires>=Date.now();
  if(prior){if(matching)tickets.delete(token);return await replay(db,account,prior);}
  if(!matching)return json({error:"ONE_TIME_CONSENT_REQUIRED"},403);
  if(active)return json({error:"BUSY"},429);
  tickets.delete(token);active=true;
  let staging:string|undefined;
  try{
   // Recheck after acquiring the dispatch lock: a concurrent request may have committed.
   const completed=await repository.findCompleted(account,requestId,expected);
   if(completed)return await replay(db,account,completed);
   await admit(db,account);
   const executionId=randomUUID(),target=outputPath(executionId);
   try{await lstat(target);throw Error("execution directory already exists");}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}
   const dispatch=()=>{
    console.info("PORTABLE_MAC_EXECUTOR_DISPATCH",executionId,mode);
    return promisify(execFile)(python,["-I","-B",runner,mode,executionId],{cwd:root,env:{PATH:"/usr/bin:/bin",HOME:root,TMPDIR:root,DIM0_268_PORTABLE_ROOT:root,DIM0_268_PORTABLE_MANIFEST_SHA256:manifestSha},timeout:40_000,maxBuffer:64000});
   };
   // Membership can change during the asynchronous staging probe. Recheck
   // the restricted role before sampling consent and starting synchronously.
   if(access==="editor")await assertAnalyzerAccess(db,board,account,"editor");
   const started=access==="editor"
    ?beginRestrictedAnalyzerDispatch(request.signal,t.expires,dispatch)
    :{result:dispatch()};
   if("error" in started)return json({error:started.error},started.status);
   staging=target;
   const {stdout}=await started.result;
   const r=resultSchema.parse(JSON.parse(stdout));if(r.run_id!==executionId||r.mode!==mode)throw Error("wrong result");
   const files=await capture(r);
   await admit(db,account);
   const committed=await repository.publish({actorId:account,requestId,executionId,mode,analyzerVersion:expected.analyzerVersion,analyzerSha256:expected.analyzerSha256,sourceCommit:expected.sourceCommit,
    ...(mode==="run"?{prepared:{fixtureId:"synthetic-prepared-"+manifestSha,version:1,manifestSha256:manifestSha}}:{}),files});
   const verified=await repository.findCompleted(account,requestId,expected);
   if(!verified||verified.runId!==committed.runId||verified.executionId!==executionId)throw Error("publication not confirmed");
   await rm(staging,{recursive:true,force:true});staging=undefined;
   const sheetStatus=await setSheet(db,account,verified).catch(()=>"not-updated-reconcile");
   return success(verified,sheetStatus,r.duration_ms,false);
  }catch(error){if(error instanceof CanvasPermissionDenied||error instanceof CanvasConflict)throw error;console.error("PORTABLE_MAC_RUN_FAILED",error instanceof Error?error.name:"Unknown");return json({status:"error",stdout:"",stderr:"Fixed analyzer or canonical publication failed; do not retry an uncertain run automatically.",duration_ms:0});}
  finally{
   if(staging)await rm(staging,{recursive:true,force:true}).catch(()=>console.error("PORTABLE_MAC_TEMP_CLEANUP_UNCONFIRMED"));
   active=false;
  }
 }catch(error){if(error instanceof CanvasPermissionDenied)return json({error:"Canvas access denied"},403);if(error instanceof CanvasConflict)return json({error:"RUN_REQUEST_CONFLICT"},409);if(error instanceof z.ZodError||error instanceof SyntaxError)return json({error:"FIXED_ANALYZER_ONLY"},400);console.error("PORTABLE_MAC_REQUEST_FAILED",error instanceof Error?error.name:"Unknown");return json({error:"Portable analyzer unavailable"},503);}
}
