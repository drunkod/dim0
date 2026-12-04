import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import guest from "@patchboard/jazz-schema/jazz.permissions.json" with {type:"json"};
import {createTopicSubscription,listTopicSubscriptions,TopicSubscriptionConflict} from "../src/topic-subscriptions.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("topic rows are server-only in both policy profiles",()=>{
  for(const policy of [permissions,guest])for(const table of ["topicSubscriptions","topicSubscriptionReceipts"])assert.deepEqual(policy.tables[table],{read:"false",insert:"false",update:"false",delete:"false"});
});
test("fresh account topics keep original IDs, exact replay and isolated owner across restart",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-topic-subscriptions-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const a=uid(),b=uid(),id=uid().replaceAll("-",""),command={uid:id,topic:"  Research topic  ",rawDescription:"Original description"};
  const list=account=>listTopicSubscriptions(server.db,account);
  const create=(account,input)=>createTopicSubscription(server.db,account,input);
  try{
    assert.deepEqual(await list(a),{accountId:a,subscriptions:[]});assert.deepEqual(await list(b),{accountId:b,subscriptions:[]});
    const first=await create(a,command);assert.equal(first.replayed,false);assert.equal(first.subscription.id,id);
    assert.equal(first.subscription.version,1);assert.equal(first.subscription.userUid,a);assert.equal(first.subscription.label.markdown,"Research topic");
    assert.deepEqual(first.subscription.properties.rawDescription,{type:"text",text:"Original description"});
    assert.equal(first.subscription.createdAt,first.subscription.updatedAt);
    assert.deepEqual(await create(a,command),{...first,replayed:true});
    const before=await server.db.all(app.topicSubscriptions.where({accountId:a}));
    await assert.rejects(()=>create(a,{...command,topic:"Different topic"}),TopicSubscriptionConflict);
    await assert.rejects(()=>create(a,{...command,accountId:b}),/unrecognized/i);
    await assert.rejects(()=>create(a,{uid:uid(),topic:" "}),error=>error?.issues?.some(issue=>issue.code==="too_small"&&issue.path.join(".")==="topic"));
    assert.deepEqual(await server.db.all(app.topicSubscriptions.where({accountId:a})),before);
    assert.deepEqual(await list(b),{accountId:b,subscriptions:[]});
    const second=await create(b,{uid:id,topic:"Other account topic"});
    assert.equal(second.subscription.id,id);assert.equal(second.subscription.userUid,b);
    assert.deepEqual(await list(a),{accountId:a,subscriptions:[first.subscription]});
    assert.deepEqual(await list(b),{accountId:b,subscriptions:[second.subscription]});
    await server.close();server=await open();
    assert.deepEqual(await list(a),{accountId:a,subscriptions:[first.subscription]});
    assert.deepEqual(await list(b),{accountId:b,subscriptions:[second.subscription]});
    assert.deepEqual(await create(a,command),{...first,replayed:true});
    assert.equal((await server.db.all(app.topicSubscriptions.where({accountId:a}))).length,1);
    assert.equal((await server.db.all(app.topicSubscriptions.where({accountId:b}))).length,1);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
