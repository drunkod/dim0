import type {DatabaseSync} from "node:sqlite";
import {deletionFenced} from "./account-deletion-fence.ts";

type RegistryKey=string|DatabaseSync;
const streams=new Map<RegistryKey,Map<string,Set<()=>void>>>();
// File-backed connections to the same auth DB share a registry in this process.
// In-memory fixtures are isolated by object identity. No cross-process claim.
const key=(sql:DatabaseSync):RegistryKey=>sql.location()??sql;
export function registerAccountReadStream(sql:DatabaseSync,subjectId:string,close:()=>void):(()=>void)|null{
  if(deletionFenced(sql,subjectId))return null;
  const k=key(sql),bySubject=streams.get(k)??new Map<string,Set<()=>void>>();
  const set=bySubject.get(subjectId)??new Set<()=>void>();
  set.add(close);bySubject.set(subjectId,set);streams.set(k,bySubject);
  return ()=>{
    set.delete(close);
    if(!set.size)bySubject.delete(subjectId);
    if(!bySubject.size&&streams.get(k)===bySubject)streams.delete(k);
  };
}
/** Invoke only AFTER the durable exact subject fence committed. Each stream
 * owns its unsubscribe and response close. The registry never grants access. */
export function closeFencedAccountReadStreams(sql:DatabaseSync,subjectId:string):void{
  if(!deletionFenced(sql,subjectId))throw Error("DELETION_NOT_FENCED");
  const set=streams.get(key(sql))?.get(subjectId);
  const failures:unknown[]=[];
  for(const close of [...set??[]]){try{close()}catch(error){failures.push(error)}}
  if(failures.length)throw Error("ACCOUNT_READ_STREAM_DRAIN_UNCONFIRMED");
}
