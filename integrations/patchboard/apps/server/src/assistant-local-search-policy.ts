import {isManagedRunId} from "./assistant-managed-model-route.ts";
import {webServiceCapabilities} from "./assistant-web-services.ts";

/** This is an explicitly enabled deployment-funded configured-provider lane,
 * NOT the unbound production subscription-metering port. The local browser
 * never supplies a provider key. Existing synced/global policy is unchanged.
 * The run ID is correlation only, not a credential or billing admission. */
export function localConfiguredSearchAvailable(env:Record<string,string|undefined>=process.env):boolean{
  return env.SASH_AI_LOCAL_TAVILY_SEARCH==="1"&&webServiceCapabilities(env).search.includes("tavily");
}

/** Independent, default-off extraction admission. No local key relay. */
export function localConfiguredFetchAvailable(env:Record<string,string|undefined>=process.env):boolean{
  return env.SASH_AI_LOCAL_TAVILY_FETCH==="1"&&webServiceCapabilities(env).fetch;
}

export function localConfiguredSearchFence(request:Request,scope:{subjectId:string;accountId:string},execution:boolean):400|403|null{
  if(request.headers.get("x-device-local-search")!=="1"||request.headers.has("x-provider-key"))return 400;
  if(request.headers.get("x-expected-account-id")!==scope.accountId||
    request.headers.get("x-expected-subject-id")!==scope.subjectId)return 403;
  if(execution&&!isManagedRunId(request.headers.get("x-run-id")))return 400;
  return null;
}

/** Independent default-off short preview admission. A fetch/search opt-in
 * alone never grants local preview, and no caller key is accepted. */
export function localConfiguredPreviewAvailable(env:Record<string,string|undefined>=process.env):boolean{
  return env.SASH_AI_LOCAL_TAVILY_PREVIEW==="1"&&webServiceCapabilities(env).preview;
}
