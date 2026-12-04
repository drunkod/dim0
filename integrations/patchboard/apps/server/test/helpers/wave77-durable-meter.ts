import {isManagedRunId,type ManagedModelScope} from "../../src/assistant-managed-model-route.ts";
import {syntheticScopeKey,type SyntheticEntitlement} from "./wave76-managed-policy.ts";
import {usageRules,runDedupExpiry} from "./wave77-usage-clock.ts";
import type {FixtureUsageStore,UsageWindow} from "./wave77-usage-store.ts";

export type DurableCharge={status:200;charged:boolean}|{status:403}|{status:429;window:UsageWindow};
/** Isolated, synchronous fixture transaction. SQLite writer serialization
 * replaces the legacy race-prone SET-NX-before-enforcement sequence; a
 * duplicate can only see an already ACCEPTED run. No provider call in tx. */
export function createDurableManagedMeter(store:FixtureUsageStore,entitlement:(scope:ManagedModelScope)=>SyntheticEntitlement|null,clock:()=>number){
  function charge(scope:ManagedModelScope,runId?:string):DurableCharge{
    if(runId!==undefined&&!isManagedRunId(runId))throw Error("INVALID_RUN_ID");
    const key=syntheticScopeKey(scope);
    store.db.exec("BEGIN IMMEDIATE");
    try{
      const ent=entitlement(scope),now=clock();
      let result:DurableCharge;
      if(!ent)result={status:403};
      else{
        const expires=runDedupExpiry(now),rules=usageRules(ent,now);
        if(runId!==undefined&&store.acceptedExpiry(key,runId)>now)result={status:200,charged:false};
        else{
          result={status:200,charged:true};
          for(const rule of rules){
            if(store.increment(key,rule)>rule.limit){result={status:429,window:rule.window};break;}
          }
          if(result.status===200)store.recordAccepted(key,runId,now,expires);
        }
      }
      // A quota refusal is a confirmed accounting outcome, not a rollback.
      // Its preceding and refused-window increments must remain durable.
      store.db.exec("COMMIT");return result;
    }catch(error){store.db.exec("ROLLBACK");throw error;}
  }
  return {charge,snapshot:store.snapshot};
}
