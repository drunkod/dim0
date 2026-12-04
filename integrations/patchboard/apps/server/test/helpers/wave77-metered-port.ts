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
    completeAuthorizedTurn:async(scope,input,signal,runId)=>{
      if(signal.aborted)throw new ManagedModelPortError(503);
      const charge=meter.charge(scope,runId);
      if(charge.status!==200)throw new ManagedModelPortError(charge.status===429?429:503);
      const decision=policy.decide(scope,input.model);
      if(decision.status!==200||signal.aborted)throw new ManagedModelPortError(503);
      return provider(scope,{...input,model:decision.model},signal,runId);
    },
  };
}
