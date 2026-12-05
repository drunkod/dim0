import {effectiveJazzBilling,type BillingPlan} from "../../src/jazz-billing.ts";
import type {ManagedModelScope} from "../../src/assistant-managed-model-route.ts";

export type SyntheticAccount=ManagedModelScope&{billingEnabled:boolean;row:Parameters<typeof effectiveJazzBilling>[0]};
export type SyntheticModel={id:string;tier:"lite"|"pro";configured:boolean};
export type SyntheticEntitlement={plan:BillingPlan;billingEnabled:boolean;cycle:{start:number;end:number}|null};
export type SyntheticDecision={status:200;model:string}|{status:403|503;reason:"ACCOUNT_CHANGED"|"MODEL_DENIED"|"MODEL_UNAVAILABLE"};
export const syntheticScopeKey=(s:ManagedModelScope)=>JSON.stringify([s.subjectId,s.accountId]);
export function createSyntheticManagedPolicy(accounts:readonly SyntheticAccount[],models:readonly SyntheticModel[],clock:()=>number){
  const byScope=new Map(accounts.map(a=>[syntheticScopeKey(a),a]));
  if(byScope.size!==accounts.length||new Set(models.map(m=>m.id)).size!==models.length||models.some(m=>m.id==="auto"))throw Error("Duplicate synthetic policy identity");
  function entitlement(scope:ManagedModelScope):SyntheticEntitlement|null{
    const account=byScope.get(syntheticScopeKey(scope));
    if(!account||(account.row&&account.row.accountId!==scope.accountId))return null;
    const plan=effectiveJazzBilling(account.row,account.billingEnabled,clock()).plan;
    const start=account.row?.periodStartMs,end=account.row?.periodEndMs;
    const cycle=account.billingEnabled&&start!=null&&end!=null&&start<end?{start,end}:null;
    return {plan,billingEnabled:account.billingEnabled,cycle};
  }
  const allowed=(ent:SyntheticEntitlement,m:SyntheticModel)=>!ent.billingEnabled||ent.plan==="plus"||m.tier==="lite";
  const available=(ent:SyntheticEntitlement)=>models.filter(m=>m.configured&&allowed(ent,m));
  function catalog(scope:ManagedModelScope){
    const ent=entitlement(scope),ids=ent?available(ent).map(m=>m.id):[];
    return {auto:ids.length>0,models:ids};
  }
  function decide(scope:ManagedModelScope,model:string,complexity:"simple"|"complex"="simple"):SyntheticDecision{
    const ent=entitlement(scope);
    if(!ent)return {status:403,reason:"ACCOUNT_CHANGED"};
    if(model==="auto"){
      const choices=available(ent),tier=complexity==="complex"&&(!ent.billingEnabled||ent.plan==="plus")?"pro":"lite";
      const chosen=choices.find(m=>m.tier===tier)??choices[0];
      return chosen?{status:200,model:chosen.id}:{status:503,reason:"MODEL_UNAVAILABLE"};
    }
    const selected=models.find(m=>m.id===model);
    if(!selected||!allowed(ent,selected))return {status:403,reason:"MODEL_DENIED"};
    return selected.configured?{status:200,model:selected.id}:{status:503,reason:"MODEL_UNAVAILABLE"};
  }
  return {entitlement,catalog,decide};
}
export function syntheticRunLimits(ent:SyntheticEntitlement):{minute:number;day:number|null;month:number|null}{
  if(!ent.billingEnabled)return {minute:60,day:null,month:null};
  switch(ent.plan){
    case "free":return {minute:10,day:50,month:750};
    case "basic":return {minute:20,day:150,month:3000};
    case "plus":return {minute:40,day:1000,month:null};
  }
}
