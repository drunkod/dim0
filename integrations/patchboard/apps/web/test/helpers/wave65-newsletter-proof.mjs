import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createServer} from "node:http";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const source={type:"url",url:"https://example.com/newsletter-source",title:"Controlled source",content:"Controlled source evidence",sourceDomain:"example.com",publishedAt:"2026-12-03",tags:["fixture"]};
const tracker={description:"Controlled tracking scope",subTopics:["Research"],keywords:["fixture"],seedSources:["example.com"]};
const result={article:"## Headlines\n\nControlled article [source]("+source.url+")",sources:[source],tracker};
/** Real server-to-server HTTP transport. This replaces only the stateless
 * provider in QA, not authentication, Jazz writes, or native API handlers. */
export async function startNewsletterFixture(){
  const token=randomUUID(),calls=[],errors=[];
  let available=true,phase="normal",heldResolve,heldStart;
  const server=createServer(async(req,res)=>{
    const send=(status,body)=>{res.writeHead(status,{"content-type":"application/json"});res.end(JSON.stringify(body))};
    try{
      assert.equal(req.headers.authorization,"Bearer "+token);
      if(req.method==="GET"&&req.url==="/capabilities")return send(200,{available});
      assert.equal(req.method,"POST");assert.equal(req.url,"/generate");
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const input=JSON.parse(Buffer.concat(chunks).toString());calls.push(input);
      if(!available)return send(503,{error:"PROVIDER_UNAVAILABLE"});
      if(phase==="quota")return send(429,{error:"PROVIDER_QUOTA"});
      if(phase==="held"){heldStart?.();await new Promise(resolve=>{heldResolve=resolve});}
      send(200,{...result,tracker:input.tracker??tracker});
    }catch(error){errors.push(String(error));if(!res.headersSent)send(500,{error:"FIXTURE_ERROR"});else res.end()}
  });
  await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
  return {env:{PATCHBOARD_NEWSFEED_PIPELINE_URL:"http://127.0.0.1:"+server.address().port,PATCHBOARD_NEWSFEED_PIPELINE_TOKEN:token},
    calls,errors,setAvailable:value=>{available=value},setPhase:value=>{phase=value},
    hold:()=>{phase="held";return new Promise(resolve=>{heldStart=resolve})},
    release:()=>{phase="normal";heldResolve?.()},
    close:async()=>{heldResolve?.();await new Promise(resolve=>server.close(resolve))}};
}
export async function newsletterProof({owner,other,origin,save,fixture}){
  const page=owner.page,second=other.page,opt={timeout:30000},url=origin+"/subscriptions",root="subscriptions/newsfeeds";
  const a=owner.identity.accountId,b=other.identity.accountId,topic="Wave65 newsletter topic",desc="Wave65 original description";
  const call=async(p,accountId,path,body)=>{
    const response=await p.request.fetch(origin+"/patchboard-private/api/"+path,{
      method:body?"POST":"GET",headers:{"x-expected-account-id":accountId,...(body?{"content-type":"application/json",origin}:{})},
      ...(body?{data:body}:{}),
    });return {status:response.status(),body:await response.json()};
  };
  const button=(name,scope=page)=>scope.getByRole("button",{name,exact:true});
  const list=(p,account,sub)=>call(p,account,root+"?subscription_id="+sub);
  const detail=(p,account,sub,id)=>call(p,account,root+"/read?subscription_id="+sub+"&issue_id="+id);
  const card=name=>page.locator("button[title]").filter({hasText:name});
  const endpoint="**/patchboard-private/api/"+root+"/generate",requests=[],receipts=[],legacy=[];
  const observed=request=>{
    const path=new URL(request.url()).pathname;
    if(request.resourceType()!=="document"&&/(^|\/)subscriptions(?:\/|$)/.test(path)&&!path.startsWith("/patchboard-private/api/"))legacy.push(path);
  };
  page.on("request",observed);second.on("request",observed);
  let hold;
  const lost=async route=>{
    requests.push(route.request().postDataJSON());
    const response=await route.fetch();
    try{receipts.push({status:response.status(),body:await response.json()});await route.abort("failed")}
    finally{await response.dispose()}
  };
  try{
    await navigateStyled(page,url);await navigateStyled(second,url);
    await button("Create").click();const dialog=page.getByRole("dialog");
    await dialog.getByLabel("Topic",{exact:true}).fill(topic);await dialog.getByLabel("Description (optional)",{exact:true}).fill(desc);
    await button("Create",dialog).click();await expect(dialog).toHaveCount(0,opt);
    await expect(card(topic)).toBeVisible(opt);
    const topics=await call(page,a,"subscriptions");assert.equal(topics.status,200);
    const sub=topics.body.subscriptions.find(t=>t.label.markdown===topic).id;
    const read=()=>list(page,a,sub);
    await expect.poll(async()=> (await read()).body.issues.map(r=>r.status),opt).toEqual(["ready"]);
    const first=(await read()).body.issues[0];assert.equal(first.version,2);assert.equal(first.content,undefined);
    assert.deepEqual(fixture.calls,[{topic,rawDescription:desc,history:[]}]);
    await card(topic).click();await expect(page).toHaveURL(url+"/"+sub,opt);
    const tile=button("Create Newsfeed");await expect(tile).toBeEnabled(opt);
    await page.route(endpoint,lost,{times:1});await tile.click();
    await expect(button("Retry same issue")).toBeVisible(opt);
    assert.equal(receipts[0].status,201);assert.equal(receipts[0].body.issue.status,"ready");
    const replayResponse=page.waitForResponse(r=>r.url().endsWith("/patchboard-private/api/"+root+"/generate")&&r.request().method()==="POST",opt);
    await button("Retry same issue").click();
    const response=await replayResponse;requests.push(response.request().postDataJSON());receipts.push({status:response.status(),body:await response.json()});
    await expect(button("Retry same issue")).toHaveCount(0,opt);
    assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);
    assert.equal(receipts[1].status,200);assert.equal(receipts[1].body.replayed,true);
    assert.equal(fixture.calls.length,2);assert.deepEqual(fixture.calls[1].tracker,tracker);
    assert.deepEqual(fixture.calls[1].history,[{url:source.url,title:source.title}]);
    await page.unroute(endpoint,lost);
    const id=requests[0].uid,issueRow=page.locator('[data-newsletter-id="'+id+'"]');
    await expect(issueRow).toBeVisible(opt);
    await issueRow.getByRole("button",{name:/^Newsletter /}).click();
    await expect(page).toHaveURL(url+"/"+sub+"/newsfeeds/"+id,opt);
    await expect(page.getByText("Controlled article",{exact:false}).last()).toBeVisible(opt);
    await expect(page.getByRole("link",{name:"source",exact:true})).toHaveAttribute("href",source.url,opt);
    const before=(await detail(page,a,sub,id)).body.issue;
    assert.equal(before.content.markdown,result.article);assert.deepEqual(before.properties.newsGrid.sources,[source]);
    await navigateStyled(page,url+"/"+sub+"/newsfeeds/"+id);
    await expect(page.getByRole("link",{name:"source",exact:true})).toHaveAttribute("href",source.url,opt);
    await button("Edit newsletter").click();await page.getByLabel("Newsletter article",{exact:true}).fill("## Revised newsletter\n\nEdited fixture article");
    await button("Save").click();await expect(page.getByText("Edited fixture article",{exact:true})).toBeVisible(opt);
    await button("Mark as read").click();await expect(button("Mark as unread")).toBeVisible(opt);
    const edited=(await detail(page,a,sub,id)).body.issue;assert.equal(edited.version,4);assert.equal(edited.properties.markedAsRead.boolean,true);
    assert.deepEqual(edited.properties.newsGrid.sources,before.properties.newsGrid.sources);
    // Real same-ID topic/issue under another authenticated account is separate.
    assert.equal((await call(second,b,"subscriptions",{uid:sub,topic:"Wave65 B own topic",rawDescription:"B description"})).status,201);
    assert.equal((await detail(second,b,sub,id)).status,404);
    const independent=await call(second,b,root+"/generate",{subscriptionId:sub,uid:id});assert.equal(independent.status,201);
    const bBefore=await detail(second,b,sub,id);
    assert.equal((await detail(second,a,sub,id)).status,403);
    await navigateStyled(second,url+"/"+sub+"/newsfeeds/"+id);
    await expect(second.getByRole("link",{name:"source",exact:true})).toHaveAttribute("href",source.url,opt);
    await expect(second.getByText("Edited fixture article",{exact:true})).toHaveCount(0,opt);
    page.once("dialog",d=>d.accept());await button("Delete newsletter").click();await expect(page).toHaveURL(url+"/"+sub,opt);
    assert.equal((await detail(page,a,sub,id)).status,404);
    assert.deepEqual(await detail(second,b,sub,id),bBefore);
    const old=await call(page,a,root+"/generate",{subscriptionId:sub,uid:id});assert.equal(old.status,200);assert.equal(old.body.issue.status,"deleted");
    assert.equal(fixture.calls.length,3);
    // Provider-unavailable state remains honest; no synthetic completed issue.
    fixture.setAvailable(false);await navigateStyled(page,url+"/"+sub);
    await expect(page.getByText("Newsletter generation is unavailable",{exact:true})).toBeVisible(opt);
    await expect(button("Create Newsfeed")).toBeDisabled(opt);
    const unavailable=await call(page,a,root+"/generate",{subscriptionId:sub,uid:randomUUID()});
    assert.equal(unavailable.status,503);assert.equal(unavailable.body.issue.status,"failed");
    assert.equal((await read()).body.issues.filter(row=>row.status==="ready").length,1);
    fixture.setAvailable(true);fixture.setPhase("quota");await navigateStyled(page,url+"/"+sub);
    await expect(button("Create Newsfeed")).toBeEnabled(opt);await button("Create Newsfeed").click();
    await expect(page.getByText("Newsletter provider quota exceeded",{exact:false}).first()).toBeVisible(opt);
    assert.equal((await read()).body.issues.filter(row=>row.failure==="PROVIDER_QUOTA").length,1);
    assert.equal(fixture.calls.length,5);assert.deepEqual(fixture.errors,[]);assert.deepEqual(legacy,[]);
    await save("wave65-newsletter-result",{subscriptionId:sub,initialIssue:first.id,manualIssue:id,actualTopicCreation:true,automaticInitialGeneration:true,
      realJazz:true,realSession:true,controlledStatelessProvider:true,liveProvider:false,manualGeneration:true,exactLostResponseReplay:true,
      providerCallsForTwoApprovedCreations:2,summaryExcludesBody:true,sourceLink:true,fullArticleReload:true,editedVersion:edited.version,markedRead:true,
      sameIdIndependentAccount:true,deleteReplayNoResurrection:true,unavailableNoCompletedIssue:true,quotaVisible:true,noLegacyRequests:true});
    console.log("WAVE65_NEWSLETTER_PASS");
  }finally{await page.unroute(endpoint,lost).catch(()=>{});page.off("request",observed);second.off("request",observed);hold?.resolve?.()}
}
