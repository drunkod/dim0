import {ManagedModelPortError,type ManagedModelPort,type ManagedModelScope} from "../../src/assistant-managed-model-route.ts";
import type {createSyntheticManagedPolicy} from "./wave76-managed-policy.ts";
import type {createDurableManagedMeter} from "./wave77-durable-meter.ts";

type Input=Parameters<ManagedModelPort["completeAuthorizedTurn"]>[1];
type Provider=(scope:ManagedModelScope,input:Input,signal:AbortSignal,runId?:string)=>Promise<unknown>;
/** Explicitly injected local-only fixture adapter. The provider function is
 * supplied by a test and never opens a network connection. No route wiring
 * or auth-store access; accounting is not provider execution deduplication. */
export function createFixtureMeteredPort(policy:ReturnType<typeof createSyntheticManagedPolicy>,meter:ReturnType<typeof createDurableManagedMeter>,provider:Provider):ManagedModelPort{
  return {
    catalog:async scope=>policy.catalog(scope),
    // No input/prompt is supplied to the accounting stage. The route alone
    // calls completion after an admitted result. A provider-originated 429
    // can never originate from this synchronous committed decision.
    admitRun:async(scope,runId,signal)=>{
      if(signal.aborted)return {kind:"unavailable"};
      const charge=meter.charge(scope,runId);
      if(charge.status===429)return {kind:"quota_refused",window:charge.window};
      return charge.status===200?{kind:"admitted"}:{kind:"unavailable"};
    },
    completeAuthorizedTurn:async(scope,input,signal,runId)=>{
      if(signal.aborted)throw new ManagedModelPortError(503);
      const decision=policy.decide(scope,input.model);
      if(decision.status!==200||signal.aborted)throw new ManagedModelPortError(503);
      return provider(scope,{...input,model:decision.model},signal,runId);
    },
  };
}
