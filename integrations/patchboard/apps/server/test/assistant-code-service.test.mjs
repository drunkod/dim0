import test from "node:test";
import assert from "node:assert/strict";
import {codeInput,codeServiceCapabilities,runConfiguredCode,CodeServiceError,CodeProviderError} from "../src/assistant-code-service.ts";

const env={DAYTONA_API_KEY:"managed-fixture",DAYTONA_API_URL:"https://daytona.example/api",DAYTONA_TARGET:"eu"};
const input={code:"print(2+2)",language:"python"};
function fixture({createError,runError,output={exitCode:0,stdout:"4\n",stderr:""},run}={}){
  const calls=[];
  const factory=async(config)=>{
    calls.push(["provider",config]);
    return {
      async create(language){
        calls.push(["create",language]);
        if(createError)throw createError;
        return {
          async run(code){calls.push(["run",code]);if(runError)throw runError;return run?run():output},
          async destroy(){calls.push(["destroy"])},
        };
      },
      async dispose(){calls.push(["dispose"])},
    };
  };
  return {calls,factory};
}
test("optional provider availability and input bounds",async()=>{
  assert.deepEqual(codeServiceCapabilities({}),{managed:false,byok:false});
  assert.deepEqual(codeServiceCapabilities({...env,DAYTONA_API_KEY:""}),{managed:false,byok:true});
  assert.deepEqual(codeServiceCapabilities(env),{managed:true,byok:true});
  assert.equal(codeInput.safeParse({code:"x",language:"bash"}).success,false);
  assert.equal(codeInput.safeParse({...input,code:"x".repeat(32769)}).success,false);
  const f=fixture();
  await assert.rejects(runConfiguredCode(input,{env:{},factory:f.factory}),e=>e instanceof CodeServiceError&&e.status===503);
  assert.equal(f.calls.length,0);
});
test("managed Python result and cleanup; BYOK only overrides key",async()=>{
  const f=fixture();
  assert.deepEqual((await runConfiguredCode(input,{env,factory:f.factory})).stdout,"4\n");
  assert.deepEqual(f.calls,[["provider",{apiKey:"managed-fixture",apiUrl:env.DAYTONA_API_URL,target:"eu"}],["create","python"],["run",input.code],["destroy"],["dispose"]]);
  const b=fixture();
  const result=await runConfiguredCode({language:"javascript",code:"console.log(4)"},{env:{...env,DAYTONA_API_KEY:""},byokKey:"own-fixture",factory:b.factory});
  assert.equal(result.status,"success");assert.equal(b.calls[0][1].apiKey,"own-fixture");assert.deepEqual(b.calls[1],["create","javascript"]);
});
test("provider quota before execution returns 429; execution errors never retry",async()=>{
  const f=fixture({createError:new CodeProviderError("quota")});
  await assert.rejects(runConfiguredCode(input,{env,factory:f.factory}),e=>e instanceof CodeServiceError&&e.status===429);
  assert.deepEqual(f.calls.map(c=>c[0]),["provider","create","dispose"]);
  const q=fixture({runError:new CodeProviderError("quota")});
  assert.equal((await runConfiguredCode(input,{env,factory:q.factory})).status,"error");
  assert.deepEqual(q.calls.map(c=>c[0]),["provider","create","run","destroy","dispose"]);
});
test("timeout, program error, generic error redaction and bounded output",async()=>{
  const t=fixture({runError:new CodeProviderError("timeout")});
  assert.equal((await runConfiguredCode(input,{env,factory:t.factory})).status,"timeout");
  assert.deepEqual(t.calls.slice(-2),[["destroy"],["dispose"]]);
  const p=fixture({output:{exitCode:1,stdout:"partial",stderr:"error"}});
  const result=await runConfiguredCode(input,{env,factory:p.factory});
  assert.equal(result.status,"error");assert.equal(result.stderr,"error");
  const e=fixture({runError:new Error("provider secret fixture")});
  assert.equal((await runConfiguredCode(input,{env,factory:e.factory})).stderr,"Code execution failed");
  const b=fixture({output:{exitCode:0,stdout:"x".repeat(21000),stderr:""}});
  const bounded=await runConfiguredCode(input,{env,factory:b.factory});
  assert.equal(bounded.stdout.length,20000);assert.match(bounded.stdout,/Output truncated/);
});
test("cancellation before admission or during provider run destroys only its own sandbox",async()=>{
  const c=new AbortController();c.abort();
  const f=fixture();
  assert.equal((await runConfiguredCode(input,{env,factory:f.factory,signal:c.signal})).status,"error");
  assert.equal(f.calls.length,0);
  const running=new AbortController();
  const r=fixture({run:()=>{running.abort();return new Promise(()=>{})}});
  const result=await runConfiguredCode(input,{env,factory:r.factory,signal:running.signal});
  assert.equal(result.stderr,"Code execution canceled");assert.deepEqual(r.calls.slice(-2),[["destroy"],["dispose"]]);
});
