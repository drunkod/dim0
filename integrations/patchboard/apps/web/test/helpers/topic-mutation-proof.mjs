import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function topicMutationProof({owner,other,origin,save}){
  const page=owner.page,second=other.page,opt={timeout:30000},url=origin+"/subscriptions";
  const endpoint="**/patchboard-private/api/subscriptions/mutate";
  const id=randomUUID().replaceAll("-",""),original={uid:id,topic:"Wave63 original title",rawDescription:"Original A description"};
  const accountA=owner.identity.accountId,accountB=other.identity.accountId;
  const requests=[],responses=[],legacy=[],boundary={};
  const observe=request=>{
    const path=new URL(request.url()).pathname;
    if(request.resourceType()!=="document"&&/(^|\/)subscriptions(?:\/|$)/.test(path)&&!path.startsWith("/patchboard-private/api/"))legacy.push(path);
  };
  page.on("request",observe);second.on("request",observe);
  const call=(p,accountId,body,mutate=false)=>p.evaluate(async({accountId,body,mutate})=>{
    const response=await fetch("/patchboard-private/api/subscriptions"+(mutate?"/mutate":""),{
      credentials:"include",cache:"no-store",headers:{"x-expected-account-id":accountId,...(body?{"content-type":"application/json"}:{})},
      ...(body?{method:"POST",body:JSON.stringify(body)}:{})
    });
    return {status:response.status,body:await response.json()};
  },{accountId,body,mutate});
  const readA=()=>call(page,accountA),readB=()=>call(second,accountB);
  const card=name=>page.locator("button[title]").filter({has:page.getByText(name,{exact:true})});
  const dialog=()=>page.getByRole("dialog");
  const button=(name,scope=page)=>scope.getByRole("button",{name,exact:true});
  const mutationHandler=async route=>{
    requests.push(route.request().postDataJSON());
    boundary.post=structuredClone(requests[0]);
    const response=await route.fetch();
    try{
      responses.push({status:response.status(),body:await response.json()});
      if(requests.length===1)await route.abort("failed");else await route.fulfill({response});
    }finally{await response.dispose();}
  };
  try{
    await navigateStyled(page,url);await navigateStyled(second,url);
    await expect(button("Create")).toBeVisible(opt);
    const first=await call(page,accountA,original);assert.equal(first.status,201);assert.equal(first.body.subscription.version,1);
    const b=await call(second,accountB,{uid:id,topic:"Wave63 B own topic",rawDescription:"Independent B description"});assert.equal(b.status,201);
    await page.reload({waitUntil:"load"});await expect(card(original.topic)).toBeVisible(opt);
    const storedA=await readA(),storedB=await readB();
    assert.deepEqual(storedA.body.subscriptions,[first.body.subscription]);assert.deepEqual(storedB.body.subscriptions,[b.body.subscription]);

    // Original context-menu delete, then cancel: no write.
    await card(original.topic).click({button:"right"});
    await page.getByRole("menuitem",{name:"Delete",exact:true}).click();
    await expect(dialog()).toContainText("Delete topic?",opt);await button("Cancel",dialog()).click();
    await expect(dialog()).toHaveCount(0,opt);assert.deepEqual(await readA(),storedA);
    await card(original.topic).click();await expect(page).toHaveURL(url+"/"+id,opt);
    await button("Edit topic").click();await dialog().getByLabel("Topic",{exact:true}).fill("Discarded draft");
    await button("Cancel",dialog()).click();await expect(dialog()).toHaveCount(0,opt);assert.deepEqual(await readA(),storedA);

    // Keep an old edit form mounted while a real same-account write advances v1->v2.
    await button("Edit topic").click();await dialog().getByLabel("Topic",{exact:true}).fill("Stale draft");
    const external={kind:"edit",uid:id,expectedVersion:1,requestId:"wave63-external",topic:"Remote title",rawDescription:"Remote description"};
    const advanced=await call(page,accountA,external,true);assert.equal(advanced.status,200);assert.equal(advanced.body.version,2);
    await button("Save",dialog()).click();await expect(dialog().getByRole("alert")).toContainText("Topic changed",opt);
    await expect(button("Save",dialog())).toBeDisabled(opt);
    const remote=await readA();assert.equal(remote.body.subscriptions[0].version,2);assert.equal(remote.body.subscriptions[0].label.markdown,external.topic);
    await button("Cancel",dialog()).click();await expect(dialog()).toHaveCount(0,opt);
    await expect(card(external.topic)).toBeVisible(opt);

    const revised="Wave63 revised title",description="Wave63 revised description";
    await page.route(endpoint,mutationHandler);
    await button("Edit topic").click();
    const titleInput=dialog().getByLabel("Topic",{exact:true}),descriptionInput=dialog().getByLabel("Description (optional)",{exact:true});
    await expect(titleInput).toHaveValue(external.topic,opt);
    await expect(descriptionInput).toHaveValue(external.rawDescription,opt);
    await titleInput.fill(revised);
    await descriptionInput.fill(description);
    boundary.form={topic:await titleInput.inputValue(),rawDescription:await descriptionInput.inputValue()};
    await save("diagnostics/topic-mutation-boundary",boundary);
    await expect(titleInput).toHaveValue(revised,opt);
    await expect(descriptionInput).toHaveValue(description,opt);
    await button("Save",dialog()).click();
    await expect(dialog().getByRole("alert")).toContainText("Retry the same request",opt);
    assert.equal(responses[0].status,200);assert.equal(responses[0].body.version,3);assert.equal(responses[0].body.replayed,false);
    const firstCommit=await readA();
    boundary.canonical=firstCommit.body.subscriptions[0];
    await save("diagnostics/topic-mutation-boundary",boundary);
    assert.deepEqual(requests[0],{kind:"edit",uid:id,expectedVersion:2,requestId:requests[0].requestId,topic:revised,rawDescription:description});
    assert.ok(requests[0].requestId);
    assert.equal(boundary.canonical.version,3);
    assert.equal(boundary.canonical.label.markdown,revised);
    assert.equal(boundary.canonical.properties.rawDescription.text,description);
    await expect(dialog().getByLabel("Topic",{exact:true})).toBeDisabled(opt);
    await button("Save",dialog()).click();await expect(dialog()).toHaveCount(0,opt);
    assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);assert.deepEqual(responses[1].body,{...responses[0].body,replayed:true});
    await page.unroute(endpoint,mutationHandler);
    const committed=await readA();
    boundary.afterReplay=committed.body.subscriptions[0];
    boundary.rendered=await page.locator("button[title]").allTextContents();
    await save("diagnostics/topic-mutation-boundary",boundary);
    assert.deepEqual(committed,firstCommit);
    await expect(card(revised)).toBeVisible(opt);
    await expect(card(revised).getByText(description,{exact:true})).toBeVisible(opt);
    await expect(card(revised).getByText(external.rawDescription,{exact:true})).toHaveCount(0,opt);
    boundary.rendered=await card(revised).innerText();
    await save("diagnostics/topic-mutation-boundary",boundary);
    assert.equal(committed.body.subscriptions[0].id,id);assert.equal(committed.body.subscriptions[0].version,3);
    assert.equal(committed.body.subscriptions[0].properties.rawDescription.text,description);
    assert.equal(committed.body.subscriptions[0].createdAt,first.body.subscription.createdAt);
    const oldRetry=await call(page,accountA,original);assert.equal(oldRetry.status,200);assert.deepEqual(oldRetry.body,{...first.body,replayed:true});
    assert.deepEqual(await readA(),committed);
    await page.reload({waitUntil:"load"});await expect(card(revised)).toBeVisible(opt);
    const sidebar=page.locator('[data-sidebar="sidebar"]');await button("Toggle Sidebar").click();
    await expect(button(revised,sidebar)).toBeVisible(opt);
    await expect(button(original.topic,sidebar)).toHaveCount(0,opt);

    // Delete with frozen v3 and capture the actual UI command; verify exact replay.
    await button("Delete topic").click();await button("Cancel",dialog()).click();
    assert.deepEqual(await readA(),committed);
    let deletion;
    const capture=request=>{if(new URL(request.url()).pathname.endsWith("/subscriptions/mutate"))deletion=request.postDataJSON()};
    page.on("request",capture);
    try{
      await button("Delete topic").click();await button("Delete",dialog()).click();
      await expect(page).toHaveURL(url,opt);await expect(dialog()).toHaveCount(0,opt);
    }finally{page.off("request",capture)}
    assert.ok(deletion);assert.equal(deletion.kind,"delete");assert.equal(deletion.expectedVersion,3);
    assert.deepEqual((await readA()).body,{accountId:accountA,subscriptions:[]});
    const retry=await call(page,accountA,deletion,true);assert.equal(retry.status,200);assert.deepEqual(retry.body,{accountId:accountA,subscriptionId:id,version:4,deleted:true,replayed:true});
    const replayCreate=await call(page,accountA,original);assert.equal(replayCreate.status,200);assert.deepEqual(replayCreate.body,{...first.body,replayed:true});
    assert.deepEqual((await readA()).body,{accountId:accountA,subscriptions:[]});
    await page.reload({waitUntil:"load"});await expect(button("Create")).toBeVisible(opt);await expect(card(revised)).toHaveCount(0,opt);
    await navigateStyled(page,url+"/"+id);await expect(page.getByText("Topic not found",{exact:true})).toBeVisible(opt);
    const wrongAccount=await call(second,accountA,deletion,true);assert.equal(wrongAccount.status,403);
    assert.deepEqual(await readB(),storedB);await second.reload({waitUntil:"load"});
    await expect(second.locator("button[title]").filter({hasText:"Wave63 B own topic"})).toBeVisible(opt);
    await second.locator("button[title]").filter({hasText:"Wave63 B own topic"}).click();
    await expect(second.getByText("Independent B description",{exact:true})).toBeVisible(opt);
    assert.deepEqual(legacy,[]);
    await save("topic-mutation-result",{subscriptionId:id,cancelEditAndDelete:true,staleDraftDenied:true,versionBefore:1,concurrentVersion:2,editedVersion:3,deletedVersion:4,
      exactEditReplay:true,lostEditResponse:true,delayedCreateAfterEdit:true,delayedCreateAfterDelete:true,exactDeleteReplay:true,reloadEdited:true,sidebarRenamed:true,
      confirmedDeleteReturnsList:true,reloadDeleted:true,foreignHeaderDenied:true,sameIdOtherAccountPreserved:true,noLegacySubscriptions:true,exactFormAndPost:true,canonicalBeforeReplay:true,exactSelectedCard:true});
    console.log("TOPIC_MUTATION_PASS",id);
  }finally{await page.unroute(endpoint,mutationHandler).catch(()=>{});page.off("request",observe);second.off("request",observe);}
}
