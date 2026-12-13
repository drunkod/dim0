import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createTopicSubscription,listTopicSubscriptions,mutateTopicSubscription,TopicSubscriptionConflict} from "../src/topic-subscriptions.ts";
import {uuidFromHash} from "../src/canvas-commit-identity.ts";
import {newsletterRequest} from "../src/newsletter-routes.ts";
import {generateNewsletter,readNewsletter,mutateNewsletter} from "../src/newsletters.ts";
const initial={description:"Generated scope",subTopics:["Original subtopic"],keywords:["old keyword"],seedSources:["example.com"]};
const result={article:"# Original\n\nVerbatim Markdown",sources:[{type:"url",url:"https://example.com/a",title:"A"}],tracker:initial};
const provider=generate=>({configured:true,available:async()=>true,generate});
const fail=code=>error=>error instanceof TopicSubscriptionConflict&&error.code===code;
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("canonical tracker survives issue deletion, exact field CAS, next generation and restart",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave66-tracker-")),open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const a=uid(),b=uid(),sub=uid(),issue=uid(),create={uid:sub,topic:"Topic",rawDescription:"Original raw"};
  try{
    const original=await createTopicSubscription(server.db,a,create);
    await createTopicSubscription(server.db,b,{...create,topic:"Independent"});
    const command={subscriptionId:sub,uid:issue};
    await generateNewsletter(server.db,a,command,provider(async input=>{assert.equal(input.tracker,undefined);return result}));
    const topic=async()=> (await listTopicSubscriptions(server.db,a)).subscriptions[0];
    const seeded=await topic();assert.equal(seeded.version,2);
    assert.deepEqual(seeded.properties.description,{type:"text",text:initial.description});
    const old=(await readNewsletter(server.db,a,sub,issue)).issue;
    const change={uid:sub,expectedVersion:2,requestId:"tracker-1",kind:"tracker",patch:{description:"Edited scope"}};
    const receipt=await mutateTopicSubscription(server.db,a,change);assert.equal(receipt.version,3);
    assert.deepEqual(await mutateTopicSubscription(server.db,a,change),{...receipt,replayed:true});
    await assert.rejects(mutateTopicSubscription(server.db,a,{...change,requestId:"stale",patch:{keywords:["bad"]}}),fail("STALE_VERSION"));
    await assert.rejects(mutateTopicSubscription(server.db,a,{...change,patch:{description:"different"}}),fail("REQUEST_ID_CONFLICT"));
    await assert.rejects(mutateTopicSubscription(server.db,a,{...change,patch:{description:"x",keywords:[]}}));
    const after=await topic();assert.equal(after.properties.description.text,"Edited scope");
    assert.deepEqual(after.properties.keywords.texts,initial.keywords);assert.deepEqual(after.properties.subTopics.texts,initial.subTopics);
    assert.equal(after.properties.rawDescription.text,create.rawDescription);
    assert.equal((await mutateTopicSubscription(server.db,a,{...change,requestId:"tracker-2",expectedVersion:3,patch:{keywords:["new keyword"]}})).version,4);
    assert.equal((await mutateTopicSubscription(server.db,a,{...change,requestId:"tracker-3",expectedVersion:4,patch:{seedSources:["https://new.example.com"]}})).version,5);
    assert.deepEqual(await createTopicSubscription(server.db,a,create),{...original,replayed:true});
    assert.deepEqual((await readNewsletter(server.db,a,sub,issue)).issue,old);
    assert.equal((await listTopicSubscriptions(server.db,b)).subscriptions[0].properties.description,undefined);
    await mutateNewsletter(server.db,a,{...command,expectedVersion:2,requestId:"delete-old",kind:"delete"});
    await server.close();server=await open();
    const updated=await topic(),expected={...initial,description:"Edited scope",keywords:["new keyword"],seedSources:["https://new.example.com"]};
    assert.equal(updated.version,5);
    assert.deepEqual(updated.properties.seedSources.texts,expected.seedSources);
    await generateNewsletter(server.db,a,{...command,uid:uid()},provider(async input=>{assert.deepEqual(input.tracker,expected);assert.deepEqual(input.history,[]);return {...result,tracker:expected}}));
    const title=await mutateTopicSubscription(server.db,a,{uid:sub,expectedVersion:5,requestId:"title-edit",kind:"edit",topic:"New title",rawDescription:"New raw"});
    assert.equal(title.version,6);assert.deepEqual((await topic()).properties.keywords.texts,expected.keywords);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
test("existing Wave65 issue snapshot supplies tracker on first edit without modifying the issue",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave66-upgrade-")),server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const a=uid(),sub=uid(),issue=uid();
  try{
    await createTopicSubscription(server.db,a,{uid:sub,topic:"Existing",rawDescription:"old raw"});
    const topic=(await server.db.all(app.topicSubscriptions.where({accountId:a})))[0];
    await server.db.insert(app.newsletterIssues,{accountId:a,subscriptionId:sub,issueId:issue,topicVersion:1,version:2,status:"ready",article:result.article,sources:result.sources,tracker:initial,markedAsRead:false,failure:"",createdAtEpochMs:1,updatedAtEpochMs:2},{id:uid()}).wait({tier:"global"});
    assert.equal(topic.trackerJson,"");
    assert.equal((await listTopicSubscriptions(server.db,a)).subscriptions[0].properties.description.text,initial.description);
    const before=(await server.db.all(app.newsletterIssues.where({accountId:a,subscriptionId:sub})))[0];
    await mutateTopicSubscription(server.db,a,{uid:sub,kind:"tracker",expectedVersion:1,requestId:"upgrade",patch:{keywords:["new"]}});
    const updated=(await server.db.all(app.topicSubscriptions.where({accountId:a})))[0];
    assert.deepEqual(JSON.parse(updated.trackerJson),{...initial,keywords:["new"]});assert.equal(updated.version,2);
    assert.deepEqual((await server.db.all(app.newsletterIssues.where({accountId:a,subscriptionId:sub})))[0],before);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

test("deleting an inherited Wave65 issue preserves the displayed subscription tracker across restart and replay",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave65-delete-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const a=uid(),b=uid(),sub=uid(),latest=uid(),older=uid(),topic={uid:sub,topic:"Inherited topic",rawDescription:"Original"};
  const previous={...initial,description:"Previous tracker",keywords:["previous"]};
  const independent={...initial,description:"Other account",seedSources:["other.invalid"]};
  const list=async account=>(await listTopicSubscriptions(server.db,account)).subscriptions[0];
  const saved=async account=>(await server.db.all(app.topicSubscriptions.where({accountId:account})))[0].trackerJson;
  // Wave65 stored tracking data on ready issues, not on their parent.
  const seed=async(accountId,issueId,tracker,at)=>{
    const id=uuidFromHash("dim0:newsletter:v1",accountId,sub.replaceAll("-",""),issueId.replaceAll("-",""));
    await server.db.insert(app.newsletterIssues,{
      accountId,subscriptionId:sub,issueId,topicVersion:1,version:2,status:"ready",
      article:result.article,sources:result.sources,tracker,markedAsRead:false,failure:"",
      createdAtEpochMs:at,updatedAtEpochMs:at,
    },{id}).wait({tier:"global"});
  };
  const remove=async command=>{
    const origin="https://fixture.invalid";
    return newsletterRequest(new Request(origin+"/patchboard-private/api/subscriptions/newsfeeds/mutate",{
      method:"POST",headers:{origin,"content-type":"application/json","x-expected-account-id":a},body:JSON.stringify(command),
    }),server.db,a);
  };
  try{
    const original=await createTopicSubscription(server.db,a,topic);
    await createTopicSubscription(server.db,b,topic);
    await seed(a,older,previous,1);
    await seed(a,latest,initial,2);
    await seed(b,latest,independent,3);
    const before=await list(a),other=await list(b);
    assert.equal(before.properties.description.text,initial.description);
    assert.equal(other.properties.description.text,independent.description);
    const deletion={kind:"delete",uid:latest,subscriptionId:sub,expectedVersion:2,requestId:"delete-latest"};
    assert.equal((await remove({...deletion,expectedVersion:1})).status,409);
    assert.equal(await saved(a),"");
    const response=await remove(deletion);
    assert.equal(response.status,200);
    const receipt=await response.json();
    assert.equal(receipt.deleted,true);
    assert.deepEqual(await list(a),before);
    assert.deepEqual(JSON.parse(await saved(a)),initial);
    assert.deepEqual((await readNewsletter(server.db,a,sub,older)).issue.tracker,previous);
    assert.equal((await remove({...deletion,uid:older,requestId:"delete-last"})).status,200);
    await server.close();server=await open();
    assert.deepEqual(await (await remove(deletion)).json(),{...receipt,replayed:true});
    assert.deepEqual(await list(a),before);
    assert.deepEqual(await createTopicSubscription(server.db,a,topic),{...original,replayed:true});
    assert.deepEqual(await list(b),other);
    assert.equal(await saved(b),"");
    // A single inherited snapshot must not disappear along with the last issue.
    await mutateNewsletter(server.db,b,deletion);
    assert.deepEqual(await list(b),other);
    assert.deepEqual(JSON.parse(await saved(b)),independent);
    const calls=[];
    const next=await generateNewsletter(server.db,a,{subscriptionId:sub,uid:uid()},provider(async input=>{calls.push(input);return result}));
    assert.equal(next.issue.status,"ready");
    assert.deepEqual(calls,[{topic:topic.topic,rawDescription:topic.rawDescription,tracker:initial,history:[]}]);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
