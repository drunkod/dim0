import {AsyncLocalStorage} from "node:async_hooks";
import type {DatabaseSync} from "node:sqlite";
import {z} from "zod";
import {readBoundSession as liveSession} from "../private-auth/session-timestamps.ts";
import type {TrustedFreshPasskey} from "./account-deletion-identity.ts";
const ttl=300000;
const requestPattern=/^[A-Za-z0-9_-]{1,128}$/;
type Row={subject_id:string;account_id:string;request_id:string;original_session_id:string;expires_at_ms:number;verified_session_id:string|null;verified_at_ms:number|null};
type Scope={row:Row;verifiedAt?:number};
const ceremony=new AsyncLocalStorage<Scope>();
export function installDeletionReauth(db:DatabaseSync){
  db.exec("CREATE TABLE IF NOT EXISTS patchboard_deletion_reauth(subject_id TEXT PRIMARY KEY,account_id TEXT NOT NULL UNIQUE,request_id TEXT NOT NULL,original_session_id TEXT NOT NULL,expires_at_ms INTEGER NOT NULL,verified_session_id TEXT,verified_at_ms INTEGER)");
}
const mapping=(db:DatabaseSync,subjectId:string)=>(db.prepare("SELECT jazz_account_id FROM patchboard_jazz_identity WHERE auth_user_id=?").get(subjectId) as {jazz_account_id:string}|undefined)?.jazz_account_id;
const exactRow=(db:DatabaseSync,accountId:string,requestId:string,now:number)=>{
  const row=db.prepare("SELECT * FROM patchboard_deletion_reauth WHERE account_id=? AND request_id=? AND expires_at_ms>?").get(accountId,requestId,now) as Row|undefined;
  return row&&mapping(db,row.subject_id)===accountId?row:null;
};
export function prepareDeletionReauth(db:DatabaseSync,subjectId:string,accountId:string,sessionId:string,requestId:string,now=Date.now()){
  if(!requestPattern.test(requestId)||mapping(db,subjectId)!==accountId||!liveSession(db,sessionId,subjectId,now))throw Error("DELETION_REAUTH_REQUIRED");
  db.exec("BEGIN IMMEDIATE");
  try{
    db.prepare("DELETE FROM patchboard_deletion_reauth WHERE expires_at_ms<=?").run(now);
    const existing=db.prepare("SELECT * FROM patchboard_deletion_reauth WHERE subject_id=?").get(subjectId) as Row|undefined;
    if(existing&&(existing.request_id!==requestId||existing.account_id!==accountId||existing.original_session_id!==sessionId))throw Error("DELETION_REAUTH_CONFLICT");
    if(!existing)db.prepare("INSERT INTO patchboard_deletion_reauth(subject_id,account_id,request_id,original_session_id,expires_at_ms) VALUES(?,?,?,?,?)").run(subjectId,accountId,requestId,sessionId,now+ttl);
    db.exec("COMMIT");return {request_id:requestId,expires_at_ms:existing?.expires_at_ms??now+ttl,mutation_available:false};
  }catch(error){db.exec("ROLLBACK");throw error}
}
/** Called only inside the installed provider's authentication.afterVerification.
 * Ordinary sign-ins have no scope and are unchanged. Require WebAuthn UV for
 * this specific proof even though the installed provider permits non-UV login. */
export function captureVerifiedDeletionPasskey(db:DatabaseSync,credentialId:string,userVerified:boolean){
  const scope=ceremony.getStore();if(!scope)return;
  const now=Date.now();
  const passkey=db.prepare("SELECT userId FROM passkey WHERE credentialID=?").get(credentialId) as {userId:string}|undefined;
  if(!userVerified||passkey?.userId!==scope.row.subject_id||now>=scope.row.expires_at_ms)throw Error("DELETION_REAUTH_REQUIRED");
  scope.verifiedAt=now;
}
/** HTTP wrapper around the genuine installed passkey verify endpoint. A
 * caller-controlled session age, header or JSON flag can never mint proof. */
export async function verifyDeletionPasskeyRequest(db:DatabaseSync,request:Request,origin:string,delegate:(request:Request)=>Promise<Response>){
  const requestId=request.headers.get("x-deletion-reauth-request-id");
  if(requestId===null)return delegate(request);
  const accountId=request.headers.get("x-expected-account-id")??"";
  const denied=()=>Response.json({error:"DELETION_REAUTH_REQUIRED"},{status:403,headers:{"cache-control":"no-store"}});
  if(process.env.PATCHBOARD_ACCOUNT_DELETION_REAUTH_ENABLED!=="1"||request.method!=="POST"||request.headers.get("origin")!==origin||!requestPattern.test(requestId))return denied();
  const row=exactRow(db,accountId,requestId,Date.now());
  if(!row||row.verified_session_id)return denied();
  const scope:Scope={row};
  const response=await ceremony.run(scope,()=>delegate(request));
  if(!response.ok)return response;
  try{
    const body=await response.clone().json() as {session?:{id?:string;userId?:string};user?:{id?:string}};
    const now=Date.now(),sessionId=body.session?.id;
    const session=sessionId?liveSession(db,sessionId,row.subject_id,now):null;
    if(!scope.verifiedAt||now>=row.expires_at_ms||!sessionId||!session||sessionId===row.original_session_id||
      body.user?.id!==row.subject_id||body.session?.userId!==row.subject_id||session.createdAt<scope.verifiedAt-1000)return denied();
    const result=db.prepare("UPDATE patchboard_deletion_reauth SET verified_session_id=?,verified_at_ms=? WHERE subject_id=? AND account_id=? AND request_id=? AND expires_at_ms>? AND verified_session_id IS NULL")
      .run(sessionId,now,row.subject_id,row.account_id,row.request_id,now);
    if(result.changes!==1)return denied();
    return response;
  }catch{return denied()}
}
export function trustedDeletionProof(db:DatabaseSync,subjectId:string,accountId:string,sessionId:string,requestId:string,now=Date.now()):TrustedFreshPasskey|null{
  const row=exactRow(db,accountId,requestId,now);
  if(!row||row.subject_id!==subjectId||row.verified_session_id!==sessionId||row.verified_at_ms===null||
    row.verified_at_ms>now||now-row.verified_at_ms>=ttl||!liveSession(db,sessionId,subjectId,now))return null;
  return {subjectId,accountId,sessionId,verifiedAtMs:row.verified_at_ms};
}
const input=z.object({request_id:z.string().regex(requestPattern),confirmation:z.literal("DELETE_ACCOUNT")}).strict();
export async function deletionReauthRequest(request:Request,db:DatabaseSync,subjectId:string,accountId:string,sessionId:string){
  const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store"}});
  if(process.env.PATCHBOARD_ACCOUNT_DELETION_REAUTH_ENABLED!=="1")return json({error:"DELETION_REAUTH_UNAVAILABLE"},503);
  if(request.headers.get("x-expected-account-id")!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
  const url=new URL(request.url);
  try{
    if(request.method==="POST"){
      if(url.search||request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      const body=await request.text();if(body.length>2048)return json({error:"INVALID_INPUT"},400);
      const cmd=input.parse(JSON.parse(body));
      return json(prepareDeletionReauth(db,subjectId,accountId,sessionId,cmd.request_id),201);
    }
    if(request.method==="GET"){
      const id=url.searchParams.get("request_id")??"";
      if(!requestPattern.test(id)||[...url.searchParams.keys()].some(key=>key!=="request_id"))return json({error:"INVALID_INPUT"},400);
      return json({request_id:id,verified:!!trustedDeletionProof(db,subjectId,accountId,sessionId,id),mutation_available:false});
    }
    return json({error:"METHOD_NOT_ALLOWED"},405);
  }catch(error){
    if(error instanceof z.ZodError||error instanceof SyntaxError)return json({error:"INVALID_INPUT"},400);
    return json({error:"DELETION_REAUTH_REQUIRED"},409);
  }
}
