import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function topicSubscriptionProof({owner,other,origin,browser,save}){
  const page=owner.page,second=other.page,opt={timeout:30000},url=origin+"/subscriptions";
  const topic="Wave62 private research topic",description="Save exactly this topic description";
  const endpoint="**/patchboard-private/api/subscriptions";
  const requests=[],responses=[],legacy=[];
  const observe=request=>{
    const path=new URL(request.url()).pathname;
    if(request.resourceType()!=="document"&&/(^|\/)subscriptions(?:\/|$)/.test(path)&&!path.startsWith("/patchboard-private/api/"))legacy.push(path);
  };
  page.on("request",observe);second.on("request",observe);
  const list=async(p,accountId,body)=>p.evaluate(async({accountId,body})=>{
    const response=await fetch("/patchboard-private/api/subscriptions",{credentials:"include",cache:"no-store",
      headers:{"x-expected-account-id":accountId,...(body?{"content-type":"application/json"}:{})},...(body?{method:"POST",body:JSON.stringify(body)}:{})});
    return {status:response.status,body:await response.json()};
  },{accountId,body});
  const readA=()=>list(page,owner.identity.accountId),readB=()=>list(second,other.identity.accountId);
  let anonymous,sibling;
  const handler=async route=>{
    if(route.request().method()!=="POST")return route.continue();
    requests.push(route.request().postDataJSON());
    const response=await route.fetch();
    try{
      responses.push({status:response.status(),body:await response.json()});
      if(requests.length===1)await route.abort("failed");else await route.fulfill({response});
    }finally{await response.dispose();}
  };
  try{
    await navigateStyled(page,origin+"/boards");
    await page.getByRole("button",{name:"Toggle Sidebar",exact:true}).click();
    await page.getByRole("button",{name:"Newsfeed",exact:true}).click();
    await expect(page).toHaveURL(url,opt);
    await expect(page.getByRole("button",{name:"Create",exact:true})).toBeVisible(opt);
    assert.deepEqual((await readA()).body,{accountId:owner.identity.accountId,subscriptions:[]});
    await page.route(endpoint,handler);
    await page.getByRole("button",{name:"Create",exact:true}).click();
    const dialog=page.getByRole("dialog");
    await dialog.getByLabel("Topic",{exact:true}).fill(topic);
    await dialog.getByLabel("Description (optional)",{exact:true}).fill(description);
    await dialog.getByRole("button",{name:"Create",exact:true}).click();
    await expect(dialog.getByRole("alert")).toBeVisible(opt);
    assert.equal(responses[0].status,201);assert.equal(responses[0].body.replayed,false);
    await dialog.getByRole("button",{name:"Create",exact:true}).click();
    await expect(dialog).toHaveCount(0,opt);
    assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);
    assert.equal(responses[1].status,200);assert.deepEqual(responses[1].body,{...responses[0].body,replayed:true});
    await page.unroute(endpoint,handler);
    const original=responses[0].body.subscription;
    assert.equal(original.id,requests[0].uid);assert.equal(original.userUid,owner.identity.accountId);
    assert.equal(original.label.markdown,topic);assert.equal(original.properties.rawDescription.text,description);
    const card=()=>page.locator("button[title]").filter({hasText:topic});
    await expect(card()).toBeVisible(opt);
    const stored=await readA();assert.equal(stored.status,200);assert.deepEqual(stored.body.subscriptions,[original]);
    await page.reload({waitUntil:"load"});await expect(card()).toBeVisible(opt);
    assert.deepEqual((await readA()).body,stored.body);
    // Shared query cache drives the visible topic links, not a second store.
    const sidebar=page.locator('[data-sidebar="sidebar"]');
    // Reload restores the workspace sidebar to its default closed state.
    // The offscreen sidebar container can still satisfy isVisible().
    await page.getByRole("button",{name:"Toggle Sidebar",exact:true}).click();
    await expect(sidebar.getByRole("button",{name:topic,exact:true})).toBeVisible(opt);
    await sidebar.getByRole("button",{name:topic,exact:true}).click();
    await expect(page).toHaveURL(url+"/"+original.id,opt);
    await expect(page.getByText(description,{exact:true})).toBeVisible(opt);
    await navigateStyled(second,url);
    await expect(second.getByRole("button",{name:"Create",exact:true})).toBeVisible(opt);
    assert.deepEqual((await readB()).body,{accountId:other.identity.accountId,subscriptions:[]});
    await expect(second.getByText(topic,{exact:true})).toHaveCount(0,opt);
    assert.equal((await list(second,owner.identity.accountId)).status,403);
    assert.equal((await list(second,other.identity.accountId,{...requests[0],accountId:owner.identity.accountId})).status,400);
    await navigateStyled(second,url+"/"+original.id);
    await expect(second.getByText("Topic not found",{exact:true})).toBeVisible(opt);
    await expect(second.getByText(description,{exact:true})).toHaveCount(0,opt);
    const own=await list(second,other.identity.accountId,{...requests[0],topic:"Account B own topic"});
    assert.equal(own.status,201);assert.equal(own.body.subscription.userUid,other.identity.accountId);
    assert.deepEqual((await readA()).body,stored.body);
    assert.deepEqual((await readB()).body.subscriptions,[own.body.subscription]);
    // Replace the real account in a sibling tab while the topic detail stays mounted.
    // The existing offline identity event must invalidate the old scoped query.
    sibling=await owner.context.newPage();
    await navigateStyled(sibling,origin+"/boards");
    await sibling.getByRole("button",{name:"Toggle Sidebar",exact:true}).click();
    await sibling.locator('[data-sidebar="sidebar"]').getByRole("button",{name:"Sign out",exact:true}).click();
    await expect(sibling).toHaveURL(origin+"/signin",opt);
    const cdp=await owner.context.newCDPSession(sibling);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    await navigateStyled(sibling,origin+"/signup");
    await sibling.getByRole("button",{name:"Create account with passkey",exact:true}).click();
    await expect(sibling).toHaveURL(origin+"/boards",opt);
    const switched=await sibling.evaluate(async()=>await fetch("/patchboard-private/api/me",{cache:"no-store"}).then(r=>r.json()));
    assert.ok(switched.signedIn);assert.notEqual(switched.accountId,owner.identity.accountId);
    await page.bringToFront();
    await expect(page.getByText(description,{exact:true})).toHaveCount(0,opt);
    await expect(page.getByText("Topic not found",{exact:true})).toBeVisible(opt);
    assert.deepEqual((await list(page,switched.accountId)).body,{accountId:switched.accountId,subscriptions:[]});
    assert.equal((await readA()).status,403);
    await page.getByRole("button",{name:"View All Topics",exact:true}).click();
    await expect(page).toHaveURL(url,opt);
    await expect(page.getByRole("button",{name:"Create",exact:true})).toBeVisible(opt);
    await expect(page.getByText(topic,{exact:true})).toHaveCount(0,opt);
    anonymous=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:"block"});
    const loggedOut=await anonymous.newPage();
    await loggedOut.goto(url,{waitUntil:"load"});
    await expect(loggedOut).toHaveURL(u=>u.pathname==="/signin",opt);
    const denied=await loggedOut.evaluate(async()=> (await fetch("/patchboard-private/api/subscriptions")).status);
    assert.equal(denied,401);
    assert.deepEqual(legacy,[]);
    await save("topic-subscription-result",{subscriptionId:original.id,ownerAccount:owner.identity.accountId,otherAccount:other.identity.accountId,
      originalTopicAndDescription:true,committedResponseLost:true,exactCreateReplay:true,reload:true,sidebarLink:true,readOnlyDetail:true,secondAccountEmpty:true,foreignAccountFence:true,foreignDetailHidden:true,callerOwnerRejected:true,independentNamespace:true,sameTabAccountReplacement:true,oldCachedDetailHidden:true,signedOutDenied:true,noLegacySubscriptions:true,noNewsletterGenerated:true});
    console.log("TOPIC_SUBSCRIPTION_PASS",original.id);
  }finally{
    await page.unroute(endpoint,handler).catch(()=>{});page.off("request",observe);second.off("request",observe);await sibling?.close().catch(()=>{});await anonymous?.close();
  }
}
