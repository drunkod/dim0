import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {expect} from "@playwright/test";

const opt={timeout:6000};
export async function externalOverlapClient({owner,editor,board,api,authorize,connect,success,root}){
  assert.notEqual(owner.identity.accountId,editor.identity.accountId);
  const invitation=await api(owner.page,"invite",{board_id:board,role:"editor"});assert.equal(invitation.status,201);
  const token=new URL(invitation.body.invite_url).searchParams.get("invite");assert.ok(token);
  const joined=await api(editor.page,"join",{board_id:board,token});assert.equal(joined.status,200);
  assert.equal((await api(editor.page,"canvas?board_id="+board)).body.role,"member");
  const client=await connect(await authorize(editor,board,"board:read board:write","Wave99 independent activity Editor"));
  const gates=join(root,"wave99-activity-gates");await mkdir(gates,{mode:0o700});
  const templates=JSON.parse(await readFile(new URL("../../../../packages/jazz-schema/canvas-note-templates.json",import.meta.url),"utf8"));
  const make=(title,body,x)=>{
    const id=randomUUID(),template=structuredClone(templates.sheet);
    return {...template,id,graphUid:board,createdAt:new Date().toISOString(),
      roughSeed:Array.from(id).reduce((hash,c)=>(hash*31+c.charCodeAt(0))>>>0,0),
      label:{markdown:title},content:{markdown:body},properties:{...template.properties,nodePosition:{type:"position",position:{x,y:0}}}};
  };
  const createPayload=make("Wave99 external create","Wave99 created body",0);
  const seedPayload=make("Wave99 update before","Wave99 original update body",400);
  const manualPayload=make("Wave99 manual before","Wave99 manual body",-400);
  const get=async id=>success(await client.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}));
  const seed=await api(owner.page,"canvas/create",{board_id:board,kind:"node",payload:seedPayload});assert.equal(seed.status,201);
  const manual=await api(owner.page,"canvas/create",{board_id:board,kind:"node",payload:manualPayload});assert.equal(manual.status,201);
  const before=await get(seedPayload.id),manualBefore=await get(manualPayload.id);
  assert.equal(before.version,1);assert.equal(manualBefore.version,1);
  const updatePayload={...before.payload,version:2,label:{markdown:"Wave99 external update"},content:{markdown:"Wave99 updated body"}};
  const jobs=new Map(),rows=[];
  const begin=async(kind,read)=>{
    assert.ok(!jobs.has(kind));assert.ok(kind==="create"||kind==="update");
    const payload=kind==="create"?createPayload:updatePayload,version=kind==="create"?1:2,id=payload.id;
    const tool=kind+"_canvas_entity",args=kind==="create"?{board_id:board,kind:"node",payload}:{board_id:board,entity_id:id,expected_version:1,payload};
    const gate={id:randomUUID(),boardId:board,entityId:id,version,accountId:editor.identity.accountId};
    const path=join(gates,id+".gate.json"),ready=join(gates,gate.id+".ready"),release=join(gates,gate.id+".release");
    await writeFile(path,JSON.stringify(gate),{flag:"wx",mode:0o600});
    const call=client.callTool({name:tool,arguments:args});void call.catch(()=>{});
    const job={gate,path,ready,release,call,kind,tool,payload,id,version,released:false};jobs.set(kind,job);
    await expect.poll(async()=>{try{return JSON.parse(await readFile(ready,"utf8"))}catch{return null}},opt).toEqual(gate);
    const during=await read(id);assert.equal(during.version,version);assert.equal(during.updatedBy,editor.identity.accountId);assert.deepEqual(during.payload,payload);
    job.during=during;return job;
  };
  const releaseJob=async(job,read)=>{
    assert.equal(job.released,false);job.released=true;
    await writeFile(job.release,"",{flag:"wx",mode:0o600});
    const reply=success(await job.call);assert.deepEqual(reply,{id:job.id,board_id:board,version:job.version});
    const canonical=await get(job.id);assert.deepEqual(canonical,job.during);assert.deepEqual(await read(job.id),canonical);
    rows.push({tool:job.tool,boardId:board,entityId:job.id,version:job.version,localCorrelationId:job.gate.id,publicRequestId:null,canonical});
    return canonical;
  };
  const close=async()=>{
    for(const job of jobs.values())if(!job.released){await writeFile(job.release,"",{flag:"wx",mode:0o600}).catch(()=>{});job.released=true;}
    await Promise.allSettled([...jobs.values()].map(job=>job.call));
    await client.close();
    for(const job of jobs.values())for(const path of [job.path,job.ready,job.release])await rm(path,{force:true});
  };
  return {begin,releaseJob,close,get,rows,manualBefore,manualId:manualPayload.id,createId:createPayload.id,updateId:updatePayload.id};
}
