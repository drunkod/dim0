import {syntheticRunLimits,type SyntheticEntitlement} from "./wave76-managed-policy.ts";
import type {UsageRule} from "./wave77-usage-store.ts";

export function runDedupExpiry(now:number){
  if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(now+3600000)||!Number.isFinite(new Date(now+3600000).getTime()))throw Error("INVALID_FIXTURE_CLOCK");
  return now+3600000;
}
export function usageRules(ent:SyntheticEntitlement,now:number):UsageRule[]{
  runDedupExpiry(now);
  const iso=new Date(now).toISOString(),limits=syntheticRunLimits(ent);
  let month=iso.slice(0,7);
  if(limits.month!==null&&ent.cycle){
    const {start,end}=ent.cycle;
    // Do not guess or silently extend expired synthetic billing authority.
    // The test caller must supply the next valid cycle at the boundary.
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>now||now>=end)throw Error("FIXTURE_CYCLE_NOT_CURRENT");
    month=JSON.stringify([start,end]);
  }
  const rules:UsageRule[]=[{window:"minute",bucket:iso.slice(0,16),limit:limits.minute}];
  if(limits.day!==null)rules.push({window:"day",bucket:iso.slice(0,10),limit:limits.day});
  if(limits.month!==null)rules.push({window:"month",bucket:month,limit:limits.month});
  return rules;
}
