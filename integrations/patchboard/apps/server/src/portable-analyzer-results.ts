/** Private synthetic prototype only. No public admission or general board-write capability. */
import {createHash} from "node:crypto";
import {app} from "@patchboard/jazz-schema";
import type {Db} from "jazz-tools";
import {z} from "zod";
import {CanvasInvalid,CanvasPermissionDenied,CanvasConflict,checkAccess} from "./canvas-entity-service.ts";

const names=["impact.json","impact-report.html","impact-details.json"] as const;
const hash=(bytes:Uint8Array|string)=>createHash("sha256").update(bytes).digest("hex");
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const uuid=z.string().uuid();
const CHUNK=32*1024,MAX=16*1024*1024;
type Name=typeof names[number];
const mime=(name:Name)=>name==="impact-report.html"?"text/html" as const:"application/json" as const;
const fileSchema=z.object({name:z.enum(names),sha256:digest,bytes:z.instanceof(Uint8Array)}).strict();
const preparedSchema=z.object({fixtureId:z.string().min(1).max(128),version:z.number().int().positive(),manifestSha256:digest}).strict();
const publishSchema=z.object({
 actorId:uuid,requestId:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),executionId:uuid,
 mode:z.enum(["demo","run"]),analyzerVersion:z.literal("0.1"),analyzerSha256:digest,sourceCommit:z.string().regex(/^[a-f0-9]{40}$/),
 prepared:preparedSchema.optional(),files:z.array(fileSchema).length(3),
}).strict();
type PublishInput=z.input<typeof publishSchema>;
const id=(...parts:(string|number)[])=>{
 const h=hash(JSON.stringify(parts)).slice(0,32).split("");h[12]="5";h[16]=((parseInt(h[16]!,16)&3)|8).toString(16);
 const v=h.join("");return [v.slice(0,8),v.slice(8,12),v.slice(12,16),v.slice(16,20),v.slice(20)].join("-");
};
const artifactId=(runId:string,name:Name)=>id("portable-artifact-v1",runId,name);
const partId=(artifact:string,part:number)=>id("portable-artifact-part-v1",artifact,part);
type Reader=Pick<Db,"one">;

export async function assertAnalyzerAccess(reader:Reader,boardId:string,actorId:string,access:"read"|"editor"="read"){
 await checkAccess(reader,boardId,actorId,false);
 const board=await reader.one(app.boards.where({id:boardId}));
 if(!board||board.visibility!=="private")throw new CanvasPermissionDenied();
 if(board.ownerId===actorId)return;
 const member=await reader.one(app.boardMembers.where({boardId,userId:actorId}));
 if(!member||!(member.role==="editor"||(access==="read"&&member.role==="viewer")))throw new CanvasPermissionDenied();
}
async function readArtifactMetadata(reader:Reader,boardId:string,runId:string,filename:Name){
 const aid=artifactId(runId,filename);
 const artifact=await reader.one(app.portableAnalyzerArtifacts.where({id:aid}));
 if(!artifact||artifact.boardId!==boardId||artifact.runId!==runId||artifact.filename!==filename||
   artifact.mime!==mime(filename)||!digest.safeParse(artifact.sha256).success||
   !Number.isSafeInteger(artifact.byteLength)||artifact.byteLength<1||artifact.byteLength>MAX||
   artifact.chunkCount!==Math.ceil(artifact.byteLength/CHUNK))throw new CanvasInvalid("Invalid analyzer artifact metadata");
 return artifact;
}
async function load(reader:Reader,boardId:string,runId:string,filename:Name){
 const run=await reader.one(app.portableAnalyzerRuns.where({id:runId}));
 if(!run||run.boardId!==boardId||run.status!=="completed")throw new CanvasPermissionDenied();
 const artifact=await readArtifactMetadata(reader,boardId,runId,filename),aid=artifact.id;
 const bytes=new Uint8Array(artifact.byteLength);
 for(let part=0;part<artifact.chunkCount;part++){
  const row=await reader.one(app.portableAnalyzerChunks.where({id:partId(aid,part)}));
  const size=Math.min(CHUNK,bytes.length-part*CHUNK);
  if(!row||row.boardId!==boardId||row.artifactId!==aid||row.part!==part||row.data.length!==4*Math.ceil(size/3))
   throw new CanvasInvalid("Missing or invalid analyzer artifact chunk");
  const decoded=Buffer.from(row.data,"base64");
  if(decoded.length!==size||decoded.toString("base64")!==row.data)throw new CanvasInvalid("Invalid analyzer artifact bytes");
  bytes.set(decoded,part*CHUNK);
 }
 if(hash(bytes)!==artifact.sha256)throw new CanvasInvalid("Analyzer artifact checksum mismatch");
 return {id:aid,runId,filename,mime:artifact.mime,sha256:artifact.sha256,byteLength:artifact.byteLength,bytes};
}

/** The configured test board is trusted server configuration, not a request value.
 * The caller must have already admitted the fixed execution and authenticated the actor.
 * The specialized prototype adapters share this store; general board CRUD cannot access its tables. */
export function createPrototypeAnalyzerStore(db:Db,configuredBoardId:string,publishAccess:"read"|"editor"="read"){
 const boardId=uuid.parse(configuredBoardId);
 async function publish(raw:PublishInput){
  const parsed=publishSchema.parse(raw);
  if((parsed.mode==="run")!==Boolean(parsed.prepared))throw new CanvasInvalid("Prepared provenance required only for run");
  const files=names.map(name=>{
   const matches=parsed.files.filter(f=>f.name===name);
   if(matches.length!==1)throw new CanvasInvalid("Exactly three named reports required");
   const f=matches[0]!,bytes=Buffer.from(f.bytes);
   if(bytes.length<1||bytes.length>MAX||hash(bytes)!==f.sha256)throw new CanvasInvalid("Invalid analyzer report bytes");
   return {name,sha256:f.sha256,bytes};
  });
  const {actorId,requestId,executionId,mode,analyzerVersion,analyzerSha256,sourceCommit,prepared}=parsed;
  const runId=id("portable-run-v1",boardId,actorId,requestId);
  const fingerprint=hash(JSON.stringify({executionId,mode,analyzerVersion,analyzerSha256,sourceCommit,prepared:prepared??null,
   files:files.map(f=>[f.name,f.sha256,f.bytes.length])}));
  const readExisting=async()=>{
   await assertAnalyzerAccess(db,boardId,actorId,publishAccess);
   const prior=await db.one(app.portableAnalyzerRuns.where({id:runId}));
   if(!prior||prior.boardId!==boardId||prior.actorId!==actorId||prior.requestId!==requestId||prior.fingerprint!==fingerprint)
    throw new CanvasConflict();
   for(const f of files){const stored=await load(db,boardId,runId,f.name);if(!Buffer.from(stored.bytes).equals(f.bytes))throw new CanvasConflict();}
   await assertAnalyzerAccess(db,boardId,actorId,publishAccess);
   return {runId,executionId,artifactIds:names.map(name=>artifactId(runId,name))};
  };
  const transaction=await db.serializableTransaction(async tx=>{
   await assertAnalyzerAccess(tx,boardId,actorId,publishAccess);
   const prior=await tx.one(app.portableAnalyzerRuns.where({id:runId}));
   if(prior){if(prior.fingerprint!==fingerprint||prior.boardId!==boardId||prior.actorId!==actorId||prior.requestId!==requestId)throw new CanvasConflict();return false;}
   tx.insert(app.portableAnalyzerRuns,{boardId,actorId,requestId,executionId,mode,status:"completed",analyzerVersion,analyzerSha256,sourceCommit,fingerprint,
    ...(prepared?{preparedFixtureId:prepared.fixtureId,preparedVersion:prepared.version,preparedManifestSha256:prepared.manifestSha256}:{})},{id:runId});
   for(const f of files){
    const aid=artifactId(runId,f.name),chunkCount=Math.ceil(f.bytes.length/CHUNK);
    tx.insert(app.portableAnalyzerArtifacts,{boardId,runId,filename:f.name,mime:mime(f.name),sha256:f.sha256,byteLength:f.bytes.length,chunkCount},{id:aid});
    for(let part=0;part<chunkCount;part++)tx.insert(app.portableAnalyzerChunks,{boardId,artifactId:aid,part,data:f.bytes.subarray(part*CHUNK,(part+1)*CHUNK).toString("base64")},{id:partId(aid,part)});
   }
   return true;
  });
  // An uncertain wait is NOT a successful publication. Only acknowledged commits return success.
  if(transaction.value)await transaction.wait({timeoutMs:10000});
  return readExisting();
 }
 async function read(actorId:string,runId:string,filename:Name){
  uuid.parse(actorId);uuid.parse(runId);z.enum(names).parse(filename);
  await assertAnalyzerAccess(db,boardId,actorId);
  const result=await load(db,boardId,runId,filename);
  await assertAnalyzerAccess(db,boardId,actorId);
  return result;
 }
 async function download(actorId:string,runId:string,filename:Name){
  const result=await read(actorId,runId,filename);
  return new Response(new Uint8Array(result.bytes),{headers:{"content-type":"application/octet-stream","content-disposition":'attachment; filename="'+result.filename+'"',"content-length":String(result.byteLength),"x-content-type-options":"nosniff","content-security-policy":"sandbox; default-src 'none'","cache-control":"no-store"}});
 }
 /** An acknowledged result is scoped to the original authenticated actor and request.
  * A different mode or provenance under the same request ID is a conflict, not a new job. */
 async function findCompleted(actorId:string,requestId:string,expected:{
  mode:"demo"|"run";analyzerVersion:"0.1";analyzerSha256:string;sourceCommit:string;preparedManifestSha256?:string;
 }){
  uuid.parse(actorId);z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).parse(requestId);
  await assertAnalyzerAccess(db,boardId,actorId);
  const runId=id("portable-run-v1",boardId,actorId,requestId);
  const row=await db.one(app.portableAnalyzerRuns.where({id:runId}));
  if(!row)return null;
  if(row.boardId!==boardId||row.actorId!==actorId||row.requestId!==requestId||row.status!=="completed"||
     row.mode!==expected.mode||row.analyzerVersion!==expected.analyzerVersion||row.analyzerSha256!==expected.analyzerSha256||
     row.sourceCommit!==expected.sourceCommit||(row.preparedManifestSha256??undefined)!==expected.preparedManifestSha256)
   throw new CanvasConflict();
  const artifacts=[];
  for(const name of names){
   const f=await load(db,boardId,runId,name);
   artifacts.push({id:f.id,name:f.filename,mime:f.mime,sha256:f.sha256,bytes:f.byteLength});
  }
  await assertAnalyzerAccess(db,boardId,actorId);
  return {runId,executionId:row.executionId,requestId:row.requestId,mode:row.mode,artifacts};
 }
 /** Read-only projection of an existing completed run. Board membership is
  * deliberately independent of the initiator: invited prototype Viewers may read.
  * Never reconstruct bytes merely to list metadata. */
 async function getRun(actorId:string,runId:string){
  uuid.parse(actorId);uuid.parse(runId);
  await assertAnalyzerAccess(db,boardId,actorId);
  const row=await db.one(app.portableAnalyzerRuns.where({id:runId}));
  if(!row||row.boardId!==boardId||row.status!=="completed")throw new CanvasPermissionDenied();
  const reports=[];
  for(const name of names){
   const a=await readArtifactMetadata(db,boardId,runId,name);
   reports.push({id:a.id,name:a.filename,mime:a.mime,sha256:a.sha256,bytes:a.byteLength});
  }
  await assertAnalyzerAccess(db,boardId,actorId);
  return {board_id:boardId,run_id:runId,execution_id:row.executionId,request_id:row.requestId,
   mode:row.mode==="demo"?"Demo":"Prepared",status:row.status,analyzer_version:row.analyzerVersion,
   analyzer_sha256:row.analyzerSha256,source_commit:row.sourceCommit,
   prepared:row.mode==="run"?{fixture_id:row.preparedFixtureId,version:row.preparedVersion,manifest_sha256:row.preparedManifestSha256}:null,reports};
 }
 /** Bounded inert MCP transfer; the same read() validates full original bytes
  * and current membership on every call. No filesystem or new publication. */
 async function readReportChunk(actorId:string,runId:string,aid:string,offset:number,length:number){
  uuid.parse(actorId);uuid.parse(runId);uuid.parse(aid);
  z.number().int().min(0).max(MAX-1).parse(offset);
  z.number().int().min(1).max(16*1024).parse(length);
  await assertAnalyzerAccess(db,boardId,actorId);
  const filename=names.find(name=>artifactId(runId,name)===aid);
  if(!filename)throw new CanvasPermissionDenied();
  const f=await read(actorId,runId,filename);
  if(offset>=f.byteLength)throw new CanvasInvalid("Report offset outside original bytes");
  const end=Math.min(offset+length,f.byteLength),part=f.bytes.subarray(offset,end);
  await assertAnalyzerAccess(db,boardId,actorId);
  return {run_id:runId,artifact_id:f.id,name:f.filename,mime:f.mime,sha256:f.sha256,
   byte_length:f.byteLength,offset,chunk_byte_length:part.length,chunk_sha256:hash(part),
   encoding:"base64" as const,data:Buffer.from(part).toString("base64"),
   next_offset:end===f.byteLength?null:end};
 }
 return {publish,read,download,findCompleted,getRun,readReportChunk};
}
