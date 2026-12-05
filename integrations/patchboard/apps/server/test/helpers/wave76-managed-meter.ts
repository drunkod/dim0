import type {ManagedModelScope} from "../../src/assistant-managed-model-route.ts";
import {syntheticRunLimits,syntheticScopeKey,type SyntheticEntitlement} from "./wave76-managed-policy.ts";

const ttl=3600_000;
type Window="minute"|"day"|"month";
type Charge={status:200;charged:boolean}|{status:403}|{status:429;window:Window};
/** Deliberately test-only. Synchronous fixture avoids a concurrent first-run
 * race; no durable/distributed production counter or refund mechanism. */
export function createSyntheticManagedMeter(entitlement:(s:ManagedModelScope)=>SyntheticEntitlement|null,clock:()=>number){
  const counts=new Map<string,number>(),seen=new Map<string,number>(),accepted=new Map<string,number>();
  function charge(scope:ManagedModelScope,runId?:string):Charge{
    const ent=entitlement(scope);
    if(!ent)return {status:403};
    const scopeKey=syntheticScopeKey(scope),now=clock(),iso=new Date(now).toISOString();
    const runKey=runId?JSON.stringify([scopeKey,runId]):null;
    if(runKey&&((seen.get(runKey)??0)>now))return {status:200,charged:false};
    const limits=syntheticRunLimits(ent);
    const buckets={minute:iso.slice(0,16),day:iso.slice(0,10),month:ent.cycle?JSON.stringify([ent.cycle.start,ent.cycle.end]):iso.slice(0,7)};
    for(const window of ["minute","day","month"] as const){
      const limit=limits[window];
      if(limit===null)continue;
      const key=JSON.stringify([scopeKey,window,buckets[window]]);
      const count=(counts.get(key)??0)+1;counts.set(key,count);
      // Original Redis checks increment in order; an over-limit check is
      // not rolled back, but a rejected first run never gets a dedup slot.
      if(count>limit)return {status:429,window};
    }
    if(runKey)seen.set(runKey,now+ttl);
    accepted.set(scopeKey,(accepted.get(scopeKey)??0)+1);
    return {status:200,charged:true};
  }
  return {charge,acceptedUnits:(scope:ManagedModelScope)=>accepted.get(syntheticScopeKey(scope))??0};
}
