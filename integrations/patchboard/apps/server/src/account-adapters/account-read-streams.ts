import type {DatabaseSync} from "node:sqlite";
import {deletionFenced,reserveAccountWork,settleConfirmedAccountWork} from "./account-deletion-fence.ts";
import {nativeAccountWorkerId} from "./account-native-work.ts";

type RegistryKey=string|DatabaseSync;
type Bucket={sql:DatabaseSync;subjects:Map<string,Set<()=>void>>;timer:ReturnType<typeof setInterval>};
const streams=new Map<RegistryKey,Bucket>();
const key=(sql:DatabaseSync):RegistryKey=>sql.location()??sql;
const closeAll=(set:ReadonlySet<()=>void>|undefined)=>{
  const failures:unknown[]=[];
  for(const close of [...set??[]]){try{close()}catch(error){failures.push(error)}}
  if(failures.length)throw Error("ACCOUNT_READ_STREAM_DRAIN_UNCONFIRMED");
};
/** Poll the durable fence, not a local notification. A SQLite error must
 * close affected streams rather than keep serving an unverifiable subject. */
function poll(bucket:Bucket){
  for(const [subject,set] of [...bucket.subjects]){
    let fenced=true;
    try{fenced=deletionFenced(bucket.sql,subject)}catch{/* fail closed */}
    if(fenced){try{closeAll(set)}catch{/* durable reservation remains a blocker */}}
  }
}
export function registerAccountReadStream(sql:DatabaseSync,subjectId:string,close:()=>void):(()=>void)|null{
  if(deletionFenced(sql,subjectId))return null;
  // The opt-in deletion drain cannot prove quiescence while a remote process
  // has an open stream. Use the existing atomic work reservation, not a TTL.
  const tracking=process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED==="1";
  const lease=tracking?reserveAccountWork(sql,subjectId,"READ canvas SSE",nativeAccountWorkerId):null;
  if(tracking&&!lease)return null;
  const k=key(sql);
  let bucket=streams.get(k);
  if(!bucket){
    const created:Bucket={sql,subjects:new Map(),timer:setInterval(()=>poll(created),250)};
    created.timer.unref();streams.set(k,created);bucket=created;
  }
  const set=bucket.subjects.get(subjectId)??new Set<()=>void>();
  set.add(close);bucket.subjects.set(subjectId,set);
  const own=bucket;
  return ()=>{
    // Caller invokes this only after closing the read source and response.
    if(lease)settleConfirmedAccountWork(sql,lease);
    set.delete(close);
    if(!set.size)own.subjects.delete(subjectId);
    if(!own.subjects.size&&streams.get(k)===own){clearInterval(own.timer);streams.delete(k)}
  };
}
/** Same-process fast path, only AFTER the durable exact subject fence
 * committed. Other processes independently observe the same SQLite fence. */
export function closeFencedAccountReadStreams(sql:DatabaseSync,subjectId:string):void{
  if(!deletionFenced(sql,subjectId))throw Error("DELETION_NOT_FENCED");
  closeAll(streams.get(key(sql))?.subjects.get(subjectId));
}
