import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function newsletterActionsProof({owner,viewer,browser,board,origin,api,authorize,connect,success,save,fixture}){
  const p=owner.page,a=owner.identity.accountId,root=origin+"/subscriptions",opt={timeout:30000};
  const provider="https://api.openai.com/v1/chat/completions",topic="Wave66 tracking topic",description="Wave66 exact tracker";
  const call=async(page,account,path,body)=>{
    const response=await page.request.fetch(origin+"/patchboard-private/api/"+path,{
      method:body?"POST":"GET",headers:{"x-expected-account-id":account,...(body?{"content-type":"application/json",origin}:{})},
      ...(body?{data:body}:{}),
    });return {status:response.status(),body:await response.json()};
  };
  const button=(name,scope=p)=>scope.getByRole("button",{name,exact:true});
  const firstTopics=async()=> (await call(p,a,"subscriptions")).body.subscriptions;
  const card=name=>p.locator("button[title]").filter({hasText:name});
  const invite=await api(p,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
  assert.equal((await api(viewer.page,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  const reader=await connect(await authorize(viewer,board,"board:read","Wave66 independent newsletter canvas reader"));
  const mcp=(name,args)=>reader.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const rows=async()=> (await mcp("list_canvas_entities",{limit:500})).entities;
  let second,modelCalls=0,article="",modelErrors=[];
  const handler=async route=>{
    try{
      const body=route.request().postDataJSON();modelCalls++;
      assert.deepEqual(body.tools?.map(t=>t.function.name),["plan_answer_diagram"]);
      assert.ok(body.messages.some(m=>m.role==="user"&&m.content===article));
      const delta={tool_calls:[{index:0,id:"wave66-plan",type:"function",function:{name:"plan_answer_diagram",arguments:JSON.stringify({nodes:[{id:"a",title:"Newsletter root",markdown:"Headlines"},{id:"b",title:"Newsletter branch",markdown:"Source findings"}],links:[{source:"a",target:"b",label:"covers"}]})}}]};
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    }catch(error){modelErrors.push(String(error));await route.abort().catch(()=>{})}
  };
  try{
    await p.route(provider,handler);
    await navigateStyled(p,root);await button("Create").click();
    const create=p.getByRole("dialog");await create.getByLabel("Topic",{exact:true}).fill(topic);
    await create.getByLabel("Description (optional)",{exact:true}).fill("Initial raw");
    await button("Create",create).click();await expect(create).toHaveCount(0,opt);await expect(card(topic)).toBeVisible(opt);
    const sub=(await firstTopics()).find(t=>t.label.markdown===topic).id;
    const topicRow=async()=> (await firstTopics()).find(t=>t.id===sub);
    const list=async()=> (await call(p,a,"subscriptions/newsfeeds?subscription_id="+sub)).body.issues;
    const read=async(page,id)=> (await call(page,a,"subscriptions/newsfeeds/read?subscription_id="+sub+"&issue_id="+id)).body.issue;
    await expect.poll(async()=> (await list()).map(r=>r.status),opt).toEqual(["ready"]);
    const first=(await list())[0].id,old=await read(p,first),seeded=await topicRow();
    assert.equal(seeded.version,2);assert.equal(seeded.properties.description.text,old.tracker.description);
    await card(topic).click();await expect(p).toHaveURL(root+"/"+sub,opt);
    await button("Info view").click();
    const info=p.getByLabel("Topic tracker",{exact:true});
    await expect(info).toBeVisible(opt);await expect(info).toContainText(old.tracker.description,opt);
    await button("Edit Description").click();await info.getByRole("textbox",{name:"Description",exact:true}).fill("Cancelled tracker");
    await button("Cancel",info).click();assert.equal((await topicRow()).version,2);
    await button("Edit Description").click();await info.getByRole("textbox",{name:"Description",exact:true}).fill(description);
    const concurrent=await call(p,a,"subscriptions/mutate",{uid:sub,kind:"tracker",expectedVersion:2,requestId:randomUUID(),patch:{keywords:["Concurrent keyword"]}});
    assert.equal(concurrent.status,200);assert.equal(concurrent.body.version,3);
    await button("Save",info).click();await expect(info.getByText("Tracker changed. Your draft is preserved.",{exact:false})).toBeVisible(opt);
    await expect(info.getByRole("textbox",{name:"Description",exact:true})).toHaveValue(description,opt);
    await button("Use latest version for this draft",info).click();await button("Save",info).click();
    await expect.poll(async()=> (await topicRow()).version,opt).toBe(4);
    await expect(button("Edit Description")).toBeEnabled(opt);
    await expect(info.getByText(description,{exact:true})).toBeVisible(opt);
    await button("Edit Keywords").click();await info.getByLabel("Add keyword",{exact:true}).fill("Wave66 keyword");
    await info.getByLabel("Add keyword",{exact:true}).press("Enter");await button("Save",info).click();
    await expect.poll(async()=> (await topicRow()).version,opt).toBe(5);await expect(button("Edit Keywords")).toBeEnabled(opt);
    await button("Edit Seed sources").click();await info.getByLabel("Seed sources 1",{exact:true}).fill("https://wave66.example.com");
    await button("Save",info).click();await expect.poll(async()=> (await topicRow()).version,opt).toBe(6);await expect(button("Edit Seed sources")).toBeEnabled(opt);
    const edited=await topicRow();assert.equal(edited.version,6);assert.deepEqual(edited.properties.subTopics.texts,old.tracker.subTopics);
    const expected={description,subTopics:old.tracker.subTopics,keywords:["Concurrent keyword","Wave66 keyword"],seedSources:["https://wave66.example.com"]};
    await button("History view").click();await expect(button("Save as note")).toHaveCount(0,opt);
    await button("Create Newsfeed").click();await expect.poll(async()=> (await list()).filter(r=>r.status==="ready").length,opt).toBe(2);
    const issue=(await list()).find(r=>r.id!==first).id,committed=await read(p,issue);
    assert.equal(fixture.calls.length,2);assert.deepEqual(fixture.calls[1].tracker,expected);
    assert.deepEqual(await read(p,first),old);article=committed.content.markdown;
    const articleUrl=root+"/"+sub+"/newsfeeds/"+issue;
    await navigateStyled(p,articleUrl);await expect(button("Save as note")).toBeVisible(opt);
    await button("Copy current answer to the clipboard").click();await expect.poll(()=>p.evaluate(()=>navigator.clipboard.readText()),opt).toBe(article);
    const alternate=await api(p,"boards",{title:"Wave66 unrelated board"});assert.equal(alternate.status,201);
    const otherBoard=alternate.body.board_id,otherBefore=(await api(p,"canvas?board_id="+otherBoard)).body.entities;
    const before=await rows();
    const destination=async kind=>{
      await button(kind).click();const dialog=p.getByRole("dialog",{name:kind});
      await expect(dialog.getByRole("combobox",{name:"Destination board"})).toBeEnabled(opt);
      await dialog.getByRole("combobox",{name:"Destination board"}).selectOption(board);return dialog;
    };
    let dialog=await destination("Save as note");await button("Cancel",dialog).click();assert.deepEqual(await rows(),before);
    dialog=await destination("Mapify");await expect(dialog.getByText("Mapify requires a configured model with a remembered provider key on this device.")).toBeVisible(opt);
    await expect(button("Mapify",dialog)).toBeDisabled(opt);await button("Cancel",dialog).click();assert.equal(modelCalls,0);assert.deepEqual(await rows(),before);
    dialog=await destination("Save as note");await button("Save as note",dialog).click();
    await expect(p.getByText("Newsletter note saved",{exact:true})).toBeVisible(opt);
    const withNote=await rows(),fresh=withNote.filter(row=>!before.some(old=>old.id===row.id));assert.equal(fresh.length,1);assert.equal(fresh[0].payload.content.markdown,article);assert.equal(modelCalls,0);
    const noteId=fresh[0].id;
    await navigateStyled(p,origin+"/chats");await button("Model settings").click();
    await p.getByLabel("Model ID",{exact:true}).fill("fixture-model");await p.getByLabel("Provider API key",{exact:true}).fill("synthetic-test-key");
    await p.getByLabel("Remember provider keys on this device",{exact:true}).check();await button("Done").click();
    await navigateStyled(p,articleUrl);dialog=await destination("Mapify");await expect(button("Mapify",dialog)).toBeEnabled(opt);await button("Mapify",dialog).click();
    await expect(p.getByText("Newsletter map created",{exact:true})).toBeVisible(opt);
    const withMap=await rows(),mapRows=withMap.filter(row=>!withNote.some(old=>old.id===row.id));
    assert.equal(mapRows.filter(row=>row.kind==="node").length,2);assert.equal(mapRows.filter(row=>row.kind==="link").length,1);assert.equal(modelCalls,1);assert.deepEqual(modelErrors,[]);
    assert.deepEqual((await api(p,"canvas?board_id="+otherBoard)).body.entities,otherBefore);
    for(const row of withNote)assert.deepEqual(await mcp("get_canvas_entity",{entity_id:row.id}),row);
    assert.ok(owner.credential,"Missing disposable fixture passkey");
    second=await browser.newContext({viewport:{width:1192,height:756},ignoreHTTPSErrors:true,serviceWorkers:"block"});
    await second.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});
    const p2=await second.newPage(),cdp=await second.newCDPSession(p2);
    await cdp.send("WebAuthn.enable");const auth=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    await cdp.send("WebAuthn.addCredential",{...auth,credential:owner.credential});
    await navigateStyled(p2,origin+"/signin?next="+encodeURIComponent("/subscriptions/"+sub+"/newsfeeds/"+issue));
    await button("Sign in with passkey",p2).click();await expect(p2).toHaveURL(articleUrl,opt);
    const identity=(await api(p2,"me")).body;assert.equal(identity.id,owner.identity.id);assert.equal(identity.accountId,a);
    await expect(button("Save as note",p2)).toBeVisible(opt);assert.deepEqual(await read(p2,issue),committed);
    await button("Info view",p2).click();await expect(p2.getByLabel("Topic tracker",{exact:true})).toContainText(description,opt);
    await navigateStyled(p2,origin+"/boards/"+board);await expect(p2.getByRole("button",{name:"Share this board"})).toBeVisible(opt);
    const snapshot=(await api(p2,"canvas?board_id="+board)).body;
    assert.equal(snapshot.entities.find(row=>row.id===noteId).payload.content.markdown,article);
    for(const row of mapRows)assert.deepEqual(snapshot.entities.find(e=>e.id===row.id),row);
    await save("wave66-newsletter-actions-result",{subscriptionId:sub,issueId:issue,boardId:board,noteId,mapIds:mapRows.map(row=>row.id),trackerVersion:6,
      staleDraftRetained:true,explicitRebase:true,trackerUsedByGeneration:true,priorArticleUnchanged:true,copyExact:true,saveExactNoInference:true,
      canceledNoWrite:true,unconfiguredNoWrite:true,mapifyOnePlanningCall:true,unrelatedBoardUnchanged:true,independentViewerMcp:true,independentPasskey:true,
      controlledGeneration:true,scriptedModel:true,liveProvider:false});
    console.log("WAVE66_NEWSLETTER_ACTIONS_PASS");
  }finally{await p.unroute(provider,handler).catch(()=>{});await second?.close().catch(()=>{});await reader.close()}
}
