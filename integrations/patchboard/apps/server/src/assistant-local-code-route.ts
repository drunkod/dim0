import {z} from "zod";
import {codeInput,codeServiceCapabilities,runConfiguredCode,CodeServiceError} from "./assistant-code-service.ts";
import {isManagedRunId} from "./assistant-managed-model-route.ts";

export type LocalCodeServices={capabilities:typeof codeServiceCapabilities;run:typeof runConfiguredCode};
const configured:LocalCodeServices={capabilities:codeServiceCapabilities,run:runConfiguredCode};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
const maxBytes=262144;

/** Explicitly enabled deployment-funded computation, not a production
 * entitlement or metering port. No caller-supplied key or canonical board ID. */
export function localCodeAvailable(env:NodeJS.ProcessEnv=process.env,services:LocalCodeServices=configured):boolean{
  return env.SASH_AI_LOCAL_DAYTONA_CODE==="1"&&services.capabilities(env).managed;
}
async function boundedCodeInput(request:Request){
  if(Number(request.headers.get("content-length")||0)>maxBytes||!request.body)throw Error("Invalid input");
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];
  let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxBytes){await reader.cancel();throw Error("Invalid input")}
      chunks.push(value);
    }
    return codeInput.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  }finally{reader.releaseLock()}
}
/** Session and canonical account are verified by the private router. A
 * standalone run ID is correlation, never permission or an idempotency key.
 * The optional services port is trusted in-process test injection only. */
export async function localAssistantCodeRequest(request:Request,scope:{subjectId:string;accountId:string},verify:()=>Promise<boolean>,services:LocalCodeServices=configured):Promise<Response>{
  const url=new URL(request.url),params=url.searchParams;
  if(params.getAll("scope").length!==1||params.get("scope")!=="device-local"||[...params.keys()].some(key=>key!=="scope")||
    request.headers.has("x-provider-key"))return json({error:"INVALID_LOCAL_CODE_REQUEST"},400);
  if(request.headers.get("x-expected-account-id")!==scope.accountId||request.headers.get("x-expected-subject-id")!==scope.subjectId)
    return json({error:"ACCOUNT_CHANGED"},403);
  const capability=url.pathname.endsWith("/capabilities")&&request.method==="GET";
  const execution=url.pathname.endsWith("/run")&&request.method==="POST";
  if(!capability&&!execution)return json({error:"METHOD_NOT_ALLOWED"},405);
  const current=async()=>!request.signal.aborted&&await verify()&&!request.signal.aborted;
  if(!await current())return json({error:"ACCOUNT_CHANGED"},403);
  if(capability)return json({provider:"daytona",available:localCodeAvailable(process.env,services)});
  if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
  if(!isManagedRunId(request.headers.get("x-run-id"))||request.headers.get("content-type")!=="application/json")
    return json({error:"INVALID_LOCAL_CODE_REQUEST"},400);
  if(!localCodeAvailable(process.env,services))return json({error:"LOCAL_CODE_UNAVAILABLE"},503);
  let input:z.infer<typeof codeInput>;
  try{input=await boundedCodeInput(request)}catch{return json({error:"Invalid input"},400)}
  if(!await current())return json({error:"ACCOUNT_CHANGED"},403);
  if(!localCodeAvailable(process.env,services))return json({error:"LOCAL_CODE_UNAVAILABLE"},503);
  try{
    const result=await services.run(input,{signal:request.signal});
    if(!await current())return json({error:"ACCOUNT_CHANGED"},403);
    return json(result);
  }catch(error){
    if(error instanceof CodeServiceError)return json({error:error.message},error.status);
    return json({error:"Code interpreter unavailable"},503);
  }
}
