import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createAssistantThread,mutateAssistantThread,readAssistantThread} from "../src/assistant-chat-threads.ts";
import {assistantCodeRequest} from "../src/assistant-code-route.ts";
import {runConfiguredCode,codeServiceCapabilities} from "../src/assistant-code-service.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("global code admits only the authenticated live thread and exact version; board access remains required",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-global-code-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const a=uid(),b=uid(),board=uid(),global=uid(),local=uid(),foreign=uid();
  const db=server.db,origin="https://fixture.invalid",base=origin+"/patchboard-private/api/assistant-code/";
  const input={language:"python",code:"print(2+2)"};
  const calls=[];
  const env={DAYTONA_API_URL:"https://daytona.example/api",DAYTONA_TARGET:"fixture",DAYTONA_API_KEY:"fixture-managed"};
  const services={capabilities:()=>codeServiceCapabilities(env),run:(body,options)=>runConfiguredCode(body,{...options,env,factory:async()=>{
    calls.push("provider");
    return {create:async language=>{calls.push(language);return {run:async code=>{calls.push(code);return {exitCode:0,stdout:"4\n",stderr:""}},destroy:async()=>{calls.push("destroy")}}},dispose:async()=>{calls.push("dispose")}};
  }})};
  const invoke=(account,kind,params,options={})=>assistantCodeRequest(new Request(base+kind+"?"+new URLSearchParams(params),{
    method:kind==="run"?"POST":"GET",headers:{origin:options.origin??origin,...(kind==="run"?{"content-type":"application/json"}:{})},
    ...(kind==="run"?{body:JSON.stringify(options.body??input)}:{})
  }),db,account,options.services??services);
  const scope={scope:"global",expected_account_id:a};
  const runScope={...scope,thread_id:global,expected_version:"1"};
  try{
    await db.insert(app.boards,{title:"Private",ownerId:a},{id:board}).wait({tier:"global"});
    for(const [threadId,scopeKey,account] of [[global,"global",a],[local,board,a],[foreign,"global",b]])
      await createAssistantThread(db,account,{threadId,scopeKey,label:"Code fixture",requestId:uid()});
    const before=await readAssistantThread(db,a,global);
    assert.deepEqual(await (await invoke(a,"capabilities",scope)).json(),{managed:true,byok:true});
    const cases=[
      [b,{...runScope}, {},403],
      [a,runScope,{origin:"https://wrong.invalid"},403],
      [a,{...runScope,thread_id:foreign},{},404],
      [a,{...runScope,thread_id:local},{},404],
      [a,{...runScope,thread_id:uid()},{},404],
      [a,{...runScope,expected_version:"2"},{},409],
      [a,{...runScope,expected_version:""},{},400],
      [a,{...runScope,board_id:board},{},400],
      [a,runScope,{body:{...input,thread_id:global}},400],
      [b,{board_id:board,expected_account_id:b},{},403],
    ];
    for(const [account,params,options,status] of cases){
      const response=await invoke(account,"run",params,options);
      assert.equal(response.status,status,JSON.stringify({params,status,actual:response.status}));assert.deepEqual(calls,[]);
    }
    const ok=await invoke(a,"run",runScope);assert.equal(ok.status,200);assert.equal((await ok.json()).stdout,"4\n");
    assert.deepEqual(calls,["provider","python",input.code,"destroy","dispose"]);
    assert.deepEqual(await readAssistantThread(db,a,global),before,"Computation must not write a conversation or board");
    const unavailable={capabilities:()=>codeServiceCapabilities({}),run:(body,options)=>runConfiguredCode(body,{...options,env:{},factory:async()=>{throw Error("must not dispatch")}})};
    assert.equal((await invoke(a,"run",runScope,{services:unavailable})).status,503);
    assert.equal((await invoke(a,"run",{board_id:board,expected_account_id:a})).status,200);
    assert.equal(calls.filter(c=>c==="provider").length,2);
    await mutateAssistantThread(db,a,{threadId:global,expectedVersion:1,requestId:uid(),change:{kind:"delete"}});
    assert.equal((await invoke(a,"run",{...runScope,expected_version:"2"})).status,404);
    assert.equal(calls.filter(c=>c==="provider").length,2);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
