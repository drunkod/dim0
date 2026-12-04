import {isManagedRunId,type ManagedModelScope} from "../../src/assistant-managed-model-route.ts";
import type {createDurableManagedMeter,DurableCharge} from "./wave77-durable-meter.ts";

export type FixtureService="model"|"search"|"fetch"|"code"|"parse";
export type FixtureServiceLane="managed"|"byok-relay"|"keyless-search";
type Meter=ReturnType<typeof createDurableManagedMeter>;
type Admission=DurableCharge|{status:400}|{status:200;charged:false;exempt:true};
/** Test-only accounting after separate trusted service authorization and route
 * selection. The lane is the actual resolved synthetic provider route, NOT a
 * value copied from a client header. The run ID grants nothing. */
export function createFixtureServiceMeter(meter:Meter,allowed:(scope:ManagedModelScope,service:FixtureService,lane:FixtureServiceLane)=>boolean){
  function admit(scope:ManagedModelScope,service:FixtureService,lane:FixtureServiceLane,runId?:string):Admission{
    if(!["model","search","fetch","code","parse"].includes(service)||
      !["managed","byok-relay","keyless-search"].includes(lane)||
      (runId!==undefined&&!isManagedRunId(runId)))return {status:400};
    // Original managed-only model proxy ignores an attempted BYOK exemption.
    const resolved=service==="model"?"managed":lane;
    if(resolved==="keyless-search"&&service!=="search")return {status:400};
    if(!allowed(scope,service,resolved))return {status:403};
    if(resolved!=="managed")return {status:200,charged:false,exempt:true};
    return meter.charge(scope,runId);
  }
  async function dispatch<T>(scope:ManagedModelScope,service:FixtureService,lane:FixtureServiceLane,runId:string|undefined,provider:()=>Promise<T>){
    const admission=admit(scope,service,lane,runId);
    if(admission.status!==200)return {admission,dispatched:false as const};
    return {admission,dispatched:true as const,reply:await provider()};
  }
  return {admit,dispatch};
}
