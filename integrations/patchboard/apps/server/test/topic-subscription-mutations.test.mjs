import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {app as oldApp} from "./fixtures/pre-topic-mutations-schema/jazz.generated.ts";
import oldPermissions from "./fixtures/pre-topic-mutations-schema/private.permissions.json" with {type:"json"};
import {uuidFromHash} from "../src/canvas-commit-identity.ts";
import {createTopicSubscription,listTopicSubscriptions,mutateTopicSubscription,TopicSubscriptionConflict} from "../src/topic-subscriptions.ts";
const currentDir=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const oldDir=new URL("./fixtures/pre-topic-mutations-schema",import.meta.url).pathname;
const rowId=(a,id)=>uuidFromHash("dim0:topic-subscription:v1",a,id.replaceAll("-","").toLowerCase());
const rejectCode=code=>error=>error instanceof TopicSubscriptionConflict&&error.code===code;
const open=(path,model=app,policy=permissions)=>createJazz({app:model,permissions:policy,store:sqlite({path}),authenticate:()=>null}).ready();

test("Wave62 persisted topic migrates in place, freezes original create identity before first edit and survives restart",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-topic-upgrade-"));
  const a=uid(),id=uid().replaceAll("-",""),command={uid:id,topic:"Old topic",rawDescription:"Old description"};
  const createdAtEpochMs=1700000000000;
  let server;
  try{
    process.env.JAZZ_APP_DIR=oldDir;
    server=await open(path,oldApp,oldPermissions);
    await server.db.insert(oldApp.topicSubscriptions,{accountId:a,subscriptionId:id,topic:command.topic,rawDescription:command.rawDescription,createdAtEpochMs,updatedAtEpochMs:createdAtEpochMs},{id:rowId(a,id)}).wait({tier:"global"});
    await server.close();server=null;
    process.env.JAZZ_APP_DIR=currentDir;server=await open(path);
    const original=(await listTopicSubscriptions(server.db,a)).subscriptions[0];
    assert.equal(original.id,id);assert.equal(original.userUid,a);assert.equal(original.version,1);assert.equal(original.createdAt,new Date(createdAtEpochMs).toISOString());
    assert.equal(original.properties.rawDescription.text,command.rawDescription);
    const migrated=await server.db.one(app.topicSubscriptions.where({id:rowId(a,id)}));
    assert.equal(migrated.version,1);assert.equal(migrated.deleted,false);assert.equal(migrated.createFingerprint,"");
    const edit={kind:"edit",uid:id,expectedVersion:1,requestId:"first-edit",topic:"New title",rawDescription:"New description"};
    const changed=await mutateTopicSubscription(server.db,a,edit);assert.equal(changed.version,2);assert.equal(changed.replayed,false);
    const edited=(await listTopicSubscriptions(server.db,a)).subscriptions[0];
    assert.equal(edited.id,id);assert.equal(edited.userUid,a);assert.equal(edited.label.markdown,edit.topic);assert.equal(edited.properties.rawDescription.text,edit.rawDescription);assert.equal(edited.createdAt,original.createdAt);
    const frozen=await server.db.one(app.topicSubscriptions.where({id:rowId(a,id)}));assert.match(frozen.createFingerprint,/^[a-f0-9]{64}$/);
    await server.close();server=await open(path);
    assert.deepEqual(await createTopicSubscription(server.db,a,command),{accountId:a,subscription:original,replayed:true});
    assert.deepEqual(await mutateTopicSubscription(server.db,a,edit),{...changed,replayed:true});
    assert.deepEqual((await listTopicSubscriptions(server.db,a)).subscriptions,[edited]);
    assert.deepEqual(await server.db.one(app.topicSubscriptions.where({id:rowId(a,id)})),frozen);
  }finally{await server?.close();process.env.JAZZ_APP_DIR=currentDir;await rm(path,{recursive:true,force:true})}
});

test("stale versions, conflicting receipts and foreign IDs leave rows/receipts unchanged; tombstone prevents resurrection",async()=>{
  process.env.JAZZ_APP_DIR=currentDir;
  const path=await mkdtemp(join(tmpdir(),"dim0-topic-mutation-"));let server=await open(path);
  const a=uid(),b=uid(),outsider=uid(),id=uid().replaceAll("-",""),originalCommand={uid:id,topic:"Initial",rawDescription:"Original"};
  const create=(account,input)=>createTopicSubscription(server.db,account,input);
  const list=account=>listTopicSubscriptions(server.db,account);
  const change=(account,input)=>mutateTopicSubscription(server.db,account,input);
  const snapshot=async()=>({rows:await server.db.all(app.topicSubscriptions),receipts:await server.db.all(app.topicSubscriptionReceipts)});
  try{
    const first=await create(a,originalCommand),other=await create(b,{uid:id,topic:"B private",rawDescription:"B description"});
    const edit={kind:"edit",uid:id,expectedVersion:1,requestId:"same-command-id",topic:"Edited",rawDescription:"Edited description"};
    const r=await change(a,edit);assert.deepEqual(r,{accountId:a,subscriptionId:id,version:2,deleted:false,replayed:false});
    assert.deepEqual(await change(a,edit),{...r,replayed:true});
    const edited=(await list(a)).subscriptions[0];assert.equal(edited.version,2);assert.equal(edited.label.markdown,edit.topic);assert.equal(edited.properties.rawDescription.text,edit.rawDescription);
    assert.equal(edited.createdAt,first.subscription.createdAt);assert.ok(Date.parse(edited.updatedAt)>Date.parse(edited.createdAt));
    assert.deepEqual(await create(a,originalCommand),{...first,replayed:true});
    const before=await snapshot();
    await assert.rejects(()=>change(a,{...edit,requestId:"different-id"}),rejectCode("STALE_VERSION"));
    await assert.rejects(()=>change(a,{...edit,topic:"Conflict"}),rejectCode("REQUEST_ID_CONFLICT"));
    await assert.rejects(()=>create(a,{...originalCommand,topic:edit.topic,rawDescription:edit.rawDescription}),rejectCode("TOPIC_ID_CONFLICT"));
    await assert.rejects(()=>change(outsider,edit),rejectCode("TOPIC_NOT_FOUND"));
    await assert.rejects(()=>change(a,{...edit,accountId:b}),error=>error?.issues?.some(issue=>issue.code==="unrecognized_keys"));
    await assert.rejects(()=>change(a,{kind:"delete",uid:id,expectedVersion:1,requestId:"stale-delete"}),rejectCode("STALE_VERSION"));
    assert.deepEqual(await snapshot(),before);
    const deletion={kind:"delete",uid:id,expectedVersion:2,requestId:"delete-a"};
    const deleted=await change(a,deletion);assert.deepEqual(deleted,{accountId:a,subscriptionId:id,version:3,deleted:true,replayed:false});
    assert.deepEqual(await list(a),{accountId:a,subscriptions:[]});
    assert.deepEqual(await list(b),{accountId:b,subscriptions:[other.subscription]});
    const tombstone=await server.db.one(app.topicSubscriptions.where({id:rowId(a,id)}));
    assert.equal(tombstone.deleted,true);assert.equal(tombstone.version,3);assert.equal(tombstone.topic,"");assert.equal(tombstone.rawDescription,"");
    const after=await snapshot();
    assert.deepEqual(await change(a,edit),{...r,replayed:true});
    assert.deepEqual(await change(a,deletion),{...deleted,replayed:true});
    assert.deepEqual(await create(a,originalCommand),{...first,replayed:true});
    await assert.rejects(()=>change(a,{...deletion,requestId:"new-deletion",expectedVersion:3}),rejectCode("TOPIC_NOT_FOUND"));
    assert.deepEqual(await snapshot(),after);
    await server.close();server=await open(path);
    assert.deepEqual(await create(a,originalCommand),{...first,replayed:true});
    assert.deepEqual(await change(a,deletion),{...deleted,replayed:true});
    assert.deepEqual(await list(a),{accountId:a,subscriptions:[]});assert.deepEqual((await list(b)).subscriptions,[other.subscription]);
    assert.deepEqual(await server.db.one(app.topicSubscriptions.where({id:rowId(a,id)})),tombstone);
    assert.equal((await server.db.all(app.topicSubscriptionReceipts.where({accountId:a}))).length,2);
    // The identical mutation ID is also independently scoped for B.
    const bEdit=await change(b,{...edit,topic:"B revised",rawDescription:"B revised description"});
    assert.equal(bEdit.version,2);assert.equal(bEdit.replayed,false);assert.deepEqual(await list(a),{accountId:a,subscriptions:[]});
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

test("Wave100 v2 topic edits both fields at v3; fresh account read and exact replay",async()=>{
  process.env.JAZZ_APP_DIR=currentDir;
  const path=await mkdtemp(join(tmpdir(),"dim0-topic-v3-"));let server=await open(path);
  const a=uid(),b=uid(),id=uid().replaceAll("-","");
  try{
    const first=await createTopicSubscription(server.db,a,{uid:id,topic:"Original title",rawDescription:"Original description"});
    const other=await createTopicSubscription(server.db,b,{uid:id,topic:"Other title",rawDescription:"Other description"});
    const remote={kind:"edit",uid:id,expectedVersion:1,requestId:"remote-v2",topic:"Remote title",rawDescription:"Remote description"};
    assert.equal((await mutateTopicSubscription(server.db,a,remote)).version,2);
    const edit={kind:"edit",uid:id,expectedVersion:2,requestId:"revised-v3",topic:"Wave63 revised title",rawDescription:"Wave63 revised description"};
    const result=await mutateTopicSubscription(server.db,a,edit);
    assert.deepEqual(result,{accountId:a,subscriptionId:id,version:3,deleted:false,replayed:false});
    const snapshot=await listTopicSubscriptions(server.db,a);
    assert.equal(snapshot.subscriptions.length,1);
    const row=snapshot.subscriptions[0];assert.equal(row.version,3);assert.equal(row.id,id);
    assert.equal(row.createdAt,first.subscription.createdAt);assert.equal(row.label.markdown,edit.topic);assert.equal(row.properties.rawDescription.text,edit.rawDescription);
    const raw=await server.db.one(app.topicSubscriptions.where({id:rowId(a,id)}));
    assert.equal(raw.topic,edit.topic);assert.equal(raw.rawDescription,edit.rawDescription);assert.equal(raw.version,3);
    await server.close();server=await open(path);
    assert.deepEqual(await mutateTopicSubscription(server.db,a,edit),{...result,replayed:true});
    assert.deepEqual(await listTopicSubscriptions(server.db,a),snapshot);
    assert.deepEqual(await listTopicSubscriptions(server.db,b),{accountId:b,subscriptions:[other.subscription]});
    assert.deepEqual(await server.db.one(app.topicSubscriptions.where({id:rowId(a,id)})),raw);
    assert.equal((await server.db.all(app.topicSubscriptionReceipts.where({accountId:a}))).length,2);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
