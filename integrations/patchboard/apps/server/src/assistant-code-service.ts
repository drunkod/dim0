import {z} from "zod";

export const codeInput=z.object({code:z.string().min(1).max(32768),language:z.enum(["python","javascript"])}).strict();
type CodeInput=z.infer<typeof codeInput>;
type CodeResult={status:"success"|"error"|"timeout";stdout:string;stderr:string;duration_ms:number};
type Config={apiKey:string;apiUrl:string;target:string};
type SandboxPort={run:(code:string)=>Promise<{exitCode:number;stdout:string;stderr:string}>;destroy:()=>Promise<void>};
type ProviderPort={create:(language:CodeInput["language"])=>Promise<SandboxPort>;dispose:()=>Promise<void>};
type Factory=(config:Config,env:NodeJS.ProcessEnv)=>Promise<ProviderPort>;

export class CodeServiceError extends Error {
  constructor(readonly status:429|503,message:string){super(message)}
}
export class CodeProviderError extends Error {
  constructor(readonly kind:"quota"|"timeout"|"error"){super(kind)}
}
export function codeServiceCapabilities(env:NodeJS.ProcessEnv=process.env){
  const byok=Boolean(env.DAYTONA_API_URL?.trim()&&env.DAYTONA_TARGET?.trim());
  return {managed:byok&&Boolean(env.DAYTONA_API_KEY?.trim()),byok};
}

const CREATE_SECONDS=30,RUN_SECONDS=60,STOP_MINUTES=5,MAX_ACTIVE=20,MAX_OUTPUT=20000;
let active=0;
function bounded(value:string){
  const suffix="\n[Output truncated]";
  return value.length<=MAX_OUTPUT?value:value.slice(0,MAX_OUTPUT-suffix.length)+suffix;
}
function aborted(signal?:AbortSignal){if(signal?.aborted)throw new DOMException("Code run canceled","AbortError")}
async function waitForRun<T>(operation:Promise<T>,signal?:AbortSignal):Promise<T>{
  if(!signal)return operation;
  let listener:()=>void=()=>{};
  const canceled=new Promise<never>((_,reject)=>{
    listener=()=>reject(new DOMException("Code run canceled","AbortError"));
    if(signal.aborted)listener();else signal.addEventListener("abort",listener,{once:true});
  });
  try{return await Promise.race([operation,canceled])}finally{signal.removeEventListener("abort",listener)}
}

/** Match the original 0.151.0 Daytona provider. Nothing executes on the SashAI host. */
const daytonaFactory:Factory=async(config,env)=>{
  const {Daytona,Image,DaytonaTimeoutError,DaytonaRateLimitError}=await import("@daytonaio/sdk");
  const normalize=(error:unknown)=>{
    if(error instanceof DaytonaTimeoutError)return new CodeProviderError("timeout");
    if(error instanceof DaytonaRateLimitError)return new CodeProviderError("quota");
    return new CodeProviderError("error");
  };
  const daytona=new Daytona(config);
  return {
    async create(language){
      const family=language==="javascript"?"NODE":"PYTHON";
      const snapshot=env["DAYTONA_SNAPSHOT_"+family]||(family==="PYTHON"?env.DAYTONA_SNAPSHOT:undefined);
      const familyImage=env["DAYTONA_IMAGE_"+family];
      const legacyImage=family==="PYTHON"?env.DAYTONA_IMAGE:undefined;
      const common={language,autoStopInterval:STOP_MINUTES,networkBlockAll:true,ephemeral:true,public:false};
      try{
        // Family-specific source takes precedence over legacy Python-only defaults.
        const familySnapshot=env["DAYTONA_SNAPSHOT_"+family];
        const selectedSnapshot=familySnapshot||(!familyImage?snapshot:undefined);
        const sandbox=selectedSnapshot
          ? await daytona.create({...common,snapshot:selectedSnapshot},{timeout:CREATE_SECONDS})
          : await daytona.create({...common,image:familyImage||legacyImage||(family==="NODE"?Image.base("node:20-slim"):Image.debianSlim("3.13"))},{timeout:CREATE_SECONDS});
        return {
          async run(code){
            try{
              const response=await sandbox.process.codeRun(code,undefined,RUN_SECONDS);
              const stdout=response.artifacts?.stdout||response.result||"";
              return {exitCode:response.exitCode,stdout,stderr:response.exitCode===0?"":response.result||"Execution failed."};
            }catch(error){throw normalize(error)}
          },
          destroy:()=>sandbox.delete(RUN_SECONDS),
        };
      }catch(error){throw normalize(error)}
    },
    dispose:()=>daytona[Symbol.asyncDispose](),
  };
};

/** No automatic retry of an execution with an uncertain outcome. A 429 is
 * returned only before a sandbox handle exists, allowing original managed -> BYOK fallback. */
export async function runConfiguredCode(input:CodeInput,options:{
  env?:NodeJS.ProcessEnv;byokKey?:string;signal?:AbortSignal;factory?:Factory
}={}):Promise<CodeResult>{
  const env=options.env??process.env,caps=codeServiceCapabilities(env);
  const apiKey=(options.byokKey||env.DAYTONA_API_KEY||"").trim();
  if(!caps.byok||!apiKey)throw new CodeServiceError(503,"Code interpreter is not configured");
  if(active>=MAX_ACTIVE)throw new CodeServiceError(503,"Code interpreter is busy");
  const start=Date.now();
  const result=(status:CodeResult["status"],stdout="",stderr=""):CodeResult=>({
    status,stdout:bounded(stdout),stderr:bounded(stderr),duration_ms:Date.now()-start,
  });
  let provider:ProviderPort|undefined,sandbox:SandboxPort|undefined;
  let outcome:CodeResult=result("error","","Code execution failed");
  active++;
  try{
    aborted(options.signal);
    provider=await (options.factory??daytonaFactory)({apiKey,apiUrl:env.DAYTONA_API_URL!.trim(),target:env.DAYTONA_TARGET!.trim()},env);
    aborted(options.signal);
    sandbox=await provider.create(input.language);
    aborted(options.signal);
    const output=await waitForRun(sandbox.run(input.code),options.signal);
    outcome=result(output.exitCode===0?"success":"error",output.stdout,output.stderr);
  }catch(error){
    if(options.signal?.aborted)outcome=result("error","","Code execution canceled");
    else if(error instanceof CodeProviderError&&error.kind==="timeout")outcome=result("timeout","","Code execution exceeded its time limit");
    else if(!sandbox&&error instanceof CodeProviderError&&error.kind==="quota")throw new CodeServiceError(429,"Code provider quota exceeded");
    else outcome=result("error","","Code execution failed");
  }finally{
    try{
      if(sandbox)await sandbox.destroy();
    }catch{outcome=result("error","","Code sandbox cleanup could not be confirmed")}
    finally{
      try{if(provider)await provider.dispose()}catch{/* no provider detail or credentials in logs */}
      active--;
    }
  }
  return outcome;
}
