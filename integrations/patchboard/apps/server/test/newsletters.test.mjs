import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import guest from "@patchboard/jazz-schema/jazz.permissions.json" with {type:"json"};
import {createTopicSubscription,mutateTopicSubscription} from "../src/topic-subscriptions.ts";
import {generateNewsletter,listNewsletters,readNewsletter,mutateNewsletter,NewsletterConflict} from "../src/newsletters.ts";
import {newsletterRequest} from "../src/newsletter-routes.ts";
import {configuredNewsletterProvider,NewsletterProviderError} from "../src/newsletter-provider.ts";

const tracker={description:"Fixture scope",subTopics:["Research"],keywords:["fixture"],seedSources:["example.com"]};
const article={article:"## Headlines\n\nFixture article",sources:[{type:"url",url:"https://example.com/fixture",title:"Fixture source",content:"Evidence",publishedAt:"2026-12-03",sourceDomain:"example.com",tags:["research"]}],tracker};
const fail=code=>error=>error instanceof NewsletterConflict&&error.code===code;
const defer=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve}};
const fixtureProvider=(generate=async()=>article)=>({configured:true,available:async()=>true,generate});
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("canonical issue lifecycle, exact replay, retained sources and read state, independent account, restart",async()=>{
  for(const policy of [permissions,guest])for(const table of ["newsletterIssues","newsletterIssueReceipts"])
    assert.deepEqual(policy.tables[table],{read:"false",insert:"false",update:"false",delete:"false"});
  const path=await mkdtemp(join(tmpdir(),"dim0-newsletter-")),open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const a=uid(),b=uid(),other=uid(),sub=uid().replaceAll("-",""),issue=uid(),command={subscriptionId:sub,uid:issue};
  const calls=[],gate=defer(),started=defer();
  const provider=fixtureProvider(async input=>{calls.push(input);started.resolve();await gate.promise;return article});
  try{
    await createTopicSubscription(server.db,a,{uid:sub,topic:"Topic A",rawDescription:"Scope A"});
    await createTopicSubscription(server.db,b,{uid:sub,topic:"Topic B",rawDescription:"Scope B"});
    await assert.rejects(generateNewsletter(server.db,a,command,configuredNewsletterProvider({})),fail("PROVIDER_UNAVAILABLE"));
    assert.deepEqual((await listNewsletters(server.db,a,sub)).issues,[]);
    const generating=generateNewsletter(server.db,a,command,provider);await Promise.race([started.promise,generating.then(()=>{throw Error("Generation finished before provider started")})]);
    const pending=(await listNewsletters(server.db,a,sub)).issues[0];assert.equal(pending.status,"pending");assert.equal(pending.version,1);assert.equal(pending.content,undefined);
    const replay=await generateNewsletter(server.db,a,command,provider);
    assert.equal(replay.replayed,true);assert.equal(replay.issue.status,"pending");assert.equal(calls.length,1);
    gate.resolve();const completed=await generating;assert.equal(completed.issue.version,2);assert.equal(completed.issue.status,"ready");
    assert.equal(completed.issue.content,undefined);assert.deepEqual(completed.issue.properties.newsGrid.sources,article.sources);
    assert.deepEqual((await readNewsletter(server.db,a,sub,issue)).issue.content,{markdown:article.article});
    assert.deepEqual(calls,[{topic:"Topic A",rawDescription:"Scope A",history:[]}]);
    assert.deepEqual(await generateNewsletter(server.db,a,command,provider),{...completed,replayed:true});
    assert.equal(calls.length,1);
    await assert.rejects(readNewsletter(server.db,b,sub,issue),fail("ISSUE_NOT_FOUND"));
    await assert.rejects(listNewsletters(server.db,other,sub),fail("TOPIC_NOT_FOUND"));
    const bResult=await generateNewsletter(server.db,b,command,fixtureProvider(async input=>{assert.equal(input.topic,"Topic B");return {...article,article:"Independent B article"}}));
    assert.equal(bResult.issue.status,"ready");
    const edit={...command,kind:"edit",expectedVersion:2,requestId:"edit-1",article:"Edited A article"};
    const editReceipt=await mutateNewsletter(server.db,a,edit);assert.equal(editReceipt.version,3);
    await assert.rejects(mutateNewsletter(server.db,a,{...edit,requestId:"stale",article:"stale"}),fail("STALE_VERSION"));
    await assert.rejects(mutateNewsletter(server.db,a,{...edit,article:"different"}),fail("REQUEST_ID_CONFLICT"));
    assert.deepEqual(await mutateNewsletter(server.db,a,edit),{...editReceipt,replayed:true});
    const read={...command,kind:"read",expectedVersion:3,requestId:"read-1",markedAsRead:true};
    assert.equal((await mutateNewsletter(server.db,a,read)).version,4);
    await server.close();server=await open();
    const restored=(await readNewsletter(server.db,a,sub,issue)).issue;
    assert.equal(restored.content.markdown,edit.article);assert.deepEqual(restored.tracker,tracker);
    assert.deepEqual(restored.properties.newsGrid.sources,article.sources);assert.equal(restored.properties.markedAsRead.boolean,true);
    const second={...command,uid:uid()};await generateNewsletter(server.db,a,second,fixtureProvider(async input=>{
      assert.deepEqual(input.history,[{url:article.sources[0].url,title:article.sources[0].title}]);
      assert.deepEqual(input.tracker,tracker);return article;
    }));
    const deletion={...command,kind:"delete",expectedVersion:4,requestId:"delete-1"};
    const removed=await mutateNewsletter(server.db,a,deletion);
    assert.equal(removed.deleted,true);assert.equal(removed.version,5);
    assert.deepEqual(await mutateNewsletter(server.db,a,deletion),{...removed,replayed:true});
    const oldCreate=await generateNewsletter(server.db,a,command,provider);
    assert.equal(oldCreate.replayed,true);assert.equal(oldCreate.issue.status,"deleted");assert.equal(calls.length,1);
    await assert.rejects(readNewsletter(server.db,a,sub,issue),fail("ISSUE_NOT_FOUND"));
    assert.deepEqual((await listNewsletters(server.db,a,sub)).issues.map(r=>r.id),[second.uid]);
    assert.equal((await readNewsletter(server.db,b,sub,issue)).issue.content.markdown,"Independent B article");
    const tomb=(await server.db.all(app.newsletterIssues.where({accountId:a,subscriptionId:sub}))).find(r=>r.issueId===issue);
    assert.deepEqual({status:tomb.status,article:tomb.article,sources:tomb.sources,tracker:tomb.tracker},{status:"deleted",article:"",sources:[],tracker:{}});
  }finally{gate.resolve();await server.close();await rm(path,{recursive:true,force:true})}
});
test("late generation after issue deletion, parent deletion or edit cannot commit; failures and replays never run twice",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-newsletter-late-")),server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready(),a=uid();
  try{
    for(const kind of ["issue","topic","edit"]){
      const sub=uid(),command={subscriptionId:sub,uid:uid()},gate=defer(),started=defer();
      await createTopicSubscription(server.db,a,{uid:sub,topic:"Initial",rawDescription:""});
      let calls=0;const provider=fixtureProvider(async()=>{calls++;started.resolve();await gate.promise;return article});
      const generating=generateNewsletter(server.db,a,command,provider);await Promise.race([started.promise,generating.then(()=>{throw Error("Generation finished before provider started")})]);
      if(kind==="issue")await mutateNewsletter(server.db,a,{...command,kind:"delete",expectedVersion:1,requestId:"delete-pending"});
      else await mutateTopicSubscription(server.db,a,{uid:sub,expectedVersion:1,requestId:"topic-"+kind,...(kind==="topic"?{kind:"delete"}:{kind:"edit",topic:"New",rawDescription:"Changed"})});
      gate.resolve();const result=await generating;
      assert.equal(result.issue.status,kind==="edit"?"failed":"deleted");assert.equal(calls,1);
      const row=(await server.db.all(app.newsletterIssues.where({accountId:a,subscriptionId:sub})))[0];
      assert.equal(row.article,"");assert.deepEqual(row.sources,[]);assert.deepEqual(row.tracker,{});
      if(kind==="topic"){await assert.rejects(listNewsletters(server.db,a,sub),fail("TOPIC_NOT_FOUND"));await assert.rejects(generateNewsletter(server.db,a,command,provider),fail("TOPIC_NOT_FOUND"))}
      else {const replay=await generateNewsletter(server.db,a,command,provider);assert.equal(replay.replayed,true);assert.equal(replay.issue.status,result.issue.status)}
      assert.equal(calls,1);
    }
    const sub=uid(),command={subscriptionId:sub,uid:uid()};await createTopicSubscription(server.db,a,{uid:sub,topic:"Quota"});
    let calls=0;const provider=fixtureProvider(async()=>{calls++;throw new NewsletterProviderError("PROVIDER_QUOTA")});
    const failed=await generateNewsletter(server.db,a,command,provider);assert.equal(failed.issue.status,"failed");assert.equal(failed.issue.failure,"PROVIDER_QUOTA");
    assert.equal((await generateNewsletter(server.db,a,command,provider)).replayed,true);assert.equal(calls,1);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
test("real Jazz route admission and configured HTTP port preserve quota, scope and strict result",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-newsletter-http-")),server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const a=uid(),b=uid(),sub=uid(),command={subscriptionId:sub,uid:uid()},origin="https://fixture.invalid",base=origin+"/patchboard-private/api/subscriptions/newsfeeds";
  const calls=[];
  const provider=configuredNewsletterProvider({PATCHBOARD_NEWSFEED_PIPELINE_URL:"http://127.0.0.1:23456",PATCHBOARD_NEWSFEED_PIPELINE_TOKEN:"fixture-token"},async(url,init)=>{
    assert.equal(init.headers.authorization,"Bearer fixture-token");
    if(url.endsWith("/capabilities"))return Response.json({available:true});
    assert.equal(url,"http://127.0.0.1:23456/generate");calls.push(JSON.parse(init.body));
    return calls.length===1?Response.json(article):new Response("quota",{status:429});
  });
  const call=(account,path,body,expected=account,source=origin,p=provider)=>newsletterRequest(new Request(base+path,{
    method:body?"POST":"GET",headers:{"x-expected-account-id":expected,origin:source,...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})
  }),server.db,account,p);
  try{
    await createTopicSubscription(server.db,a,{uid:sub,topic:"Private"});
    assert.deepEqual(await (await call(a,"/capabilities")).json(),{accountId:a,available:true});
    assert.equal((await call(b,"/generate",command,a)).status,403);
    assert.equal((await call(a,"/generate",command,a,"https://wrong.invalid")).status,403);
    assert.equal((await call(b,"/generate",command)).status,404);
    assert.equal((await call(a,"/generate",{...command,accountId:b})).status,400);
    assert.equal(calls.length,0);
    const created=await call(a,"/generate",command);assert.equal(created.status,201);
    assert.equal(calls.length,1);
    assert.equal((await call(a,"/generate",command)).status,200);assert.equal(calls.length,1);
    assert.equal((await call(b,"/read?subscription_id="+sub+"&issue_id="+command.uid)).status,404);
    const quota=await call(a,"/generate",{...command,uid:uid()});assert.equal(quota.status,429);assert.equal((await quota.json()).error,"PROVIDER_QUOTA");
    assert.equal(calls.length,2);
    assert.equal(await configuredNewsletterProvider({PATCHBOARD_NEWSFEED_PIPELINE_URL:"http://remote.invalid",PATCHBOARD_NEWSFEED_PIPELINE_TOKEN:"fixture"},()=>{throw Error("must not dispatch")}).available(),false);
    const malformed=configuredNewsletterProvider({PATCHBOARD_NEWSFEED_PIPELINE_URL:"http://127.0.0.1:23456",PATCHBOARD_NEWSFEED_PIPELINE_TOKEN:"fixture"},async()=>Response.json({...article,article:""}));
    await assert.rejects(malformed.generate({topic:"x",rawDescription:"",history:[]}),e=>e.code==="GENERATION_FAILED");
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
