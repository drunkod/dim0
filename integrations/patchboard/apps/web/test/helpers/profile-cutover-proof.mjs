import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function profileCutoverProof({owner,viewer,board,origin,api,authorize,connect,save}){
  const op=owner.page,vp=viewer.page,opt={timeout:30000};
  const profile=async page=>{const r=await api(page,"account/profile");assert.equal(r.status,200);return r.body;};
  await navigateStyled(op,origin+"/settings");
  const ownerBefore=await profile(op),viewerBefore=await profile(vp);
  assert.equal(ownerBefore.locale,"en");assert.equal(viewerBefore.locale,"en");
  const changed=await op.evaluate(async()=>{
    const url="/patchboard-private/api/account/preferences";
    const previous=await fetch(url).then(r=>r.json());
    const body=JSON.stringify({locale:"ru",expected_version:previous.version,request_id:crypto.randomUUID()});
    const write=async()=>{const r=await fetch(url,{method:"PATCH",headers:{"Content-Type":"application/json"},body});return {status:r.status,body:await r.json()};};
    const result=await write(),retry=await write();
    return {result,retry};
  });
  assert.equal(changed.result.status,200);assert.equal(changed.retry.status,200);
  assert.equal(changed.result.body.locale,"ru");
  assert.equal(changed.retry.body.version,changed.result.body.version);
  await navigateStyled(op,origin+"/settings");
  await expect(op.locator("html")).toHaveAttribute("lang","ru",opt);
  await expect(op.getByLabel("Предпочитаемый язык (BCP 47)")).toHaveValue("ru",opt);
  assert.equal((await profile(op)).locale,"ru");
  const invite=await api(op,"invite",{board_id:board,role:"viewer"});
  assert.equal(invite.status,201);
  const joined=await api(vp,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});
  assert.equal(joined.status,200);
  const russian=await connect(await authorize(owner,board,"board:read","Russian profile consent","ru"));
  const english=await connect(await authorize(viewer,board,"board:read","Independent English profile consent","en"));
  try{
    assert.equal((await profile(op)).locale,"ru");
    assert.equal((await profile(vp)).locale,"en");
    await navigateStyled(vp,origin+"/settings");
    await expect(vp.locator("html")).toHaveAttribute("lang","en",opt);
    await save("profile-cutover-result",{freshAccounts:true,replay:true,version:changed.result.body.version,ownerRussian:true,viewerEnglish:true,reload:true,independentOAuthConsent:true});
    console.log("PROFILE_CUTOVER_PASS");
  }finally{await russian.close();await english.close();}
}

// Actual same-context replacement while the settings tab remains mounted.
// All sessions, names, passkeys and request bodies are disposable fixtures.
export async function profileSessionSwitchProof({owner,origin,api,save}){
  const p=owner.page,context=owner.context,opt={timeout:30000};
  const profile=async page=>{const r=await api(page,"account/profile");assert.equal(r.status,200);return r.body};
  const preferences=async page=>{const r=await api(page,"account/preferences");assert.equal(r.status,200);return r.body};
  const activity=async page=>{const r=await api(page,"account/activity");assert.equal(r.status,200);return r.body};
  const name=page=>page.getByLabel("Display name",{exact:true});
  const locale=page=>page.getByLabel("Preferred locale (BCP 47)",{exact:true});
  const setName=async(page,value)=>{
    await expect(name(page)).toBeVisible(opt);await name(page).fill(value);
    await page.getByRole("button",{name:"Save display name",exact:true}).click();
    await expect(page.getByText("Display name saved.",{exact:true})).toBeVisible(opt);
  };
  const logout=async page=>{
    await page.bringToFront();await navigateStyled(page,origin+"/boards");
    await page.getByRole("button",{name:"Toggle Sidebar",exact:true}).click();
    await page.locator('[data-sidebar="sidebar"]').getByRole("button",{name:"Sign out",exact:true}).click();
    await expect(page).toHaveURL(origin+"/signin",opt);
  };
  let release,held,routeError,sibling;
  const gate=new Promise(resolve=>{release=resolve});
  const endpoint="**/patchboard-private/api/account/preferences";
  const mutations=[];
  const capture=r=>{
    if(r.method()==="PATCH"&&new URL(r.url()).pathname.startsWith("/patchboard-private/api/account/")){
      const h=r.headers();
      mutations.push({resource:new URL(r.url()).pathname,subject:h["x-expected-subject-id"],account:h["x-expected-account-id"],body:r.postDataJSON()});
    }
  };
  p.on("request",capture);
  const aName="Wave109 account A",bName="Wave109 account B";
  assert.ok(owner.credential);
  try{
    await navigateStyled(p,origin+"/settings");
    await setName(p,aName);
    const aBefore=await profile(p);assert.equal(aBefore.display_name,aName);assert.equal(aBefore.version,0);
    // Let the real server commit A's locale, but hold the response before the
    // old component sees it. Use a valid unsupported locale to keep EN chrome.
    const handler=async route=>{
      if(route.request().method()!=="PATCH")return route.continue();
      try{
        const h=route.request().headers();const body=route.request().postDataJSON();
        assert.equal(h["x-expected-account-id"],owner.identity.accountId);
        assert.equal(h["x-expected-subject-id"],owner.identity.id);
        assert.equal(body.expected_version,0);assert.equal(body.locale,"nl-NL");
        const response=await route.fetch();
        assert.equal(response.status(),200);
        const value=await response.json();assert.deepEqual(value,{locale:"nl-NL",version:1,changed:true});
        held={body,value};await gate;await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    };
    await p.route(endpoint,handler);
    await locale(p).fill("nl-NL");
    await p.getByRole("button",{name:"Save locale preference",exact:true}).click();
    await expect.poll(()=>held?.value?.version,opt).toBe(1);
    const aCommitted=await profile(p);assert.equal(aCommitted.locale,"nl-NL");assert.equal(aCommitted.version,1);
    const aActivity=await activity(p);assert.equal(aActivity.events.length,1);
    sibling=await context.newPage();
    await logout(sibling);
    const cdp=await context.newCDPSession(sibling);
    await cdp.send("WebAuthn.enable");
    const options={protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true};
    const auth=await cdp.send("WebAuthn.addVirtualAuthenticator",{options});
    await navigateStyled(sibling,origin+"/signup");
    await sibling.getByRole("button",{name:"Create account with passkey",exact:true}).click();
    await expect(sibling).toHaveURL(origin+"/boards",opt);
    const b=(await api(sibling,"me")).body;assert.notEqual(b.id,owner.identity.id);assert.notEqual(b.accountId,owner.identity.accountId);
    const bBefore=await profile(sibling);
    assert.equal(bBefore.version,aBefore.version);assert.equal(bBefore.locale,"en");
    assert.equal(bBefore.display_name,b.name);assert.notEqual(bBefore.display_name,aName);
    await p.bringToFront();
    await expect.poll(async()=> (await api(p,"me")).body.accountId,opt).toBe(b.accountId);
    await expect(p).toHaveURL(origin+"/settings",opt);
    await expect(name(p)).toHaveValue(bBefore.display_name,opt);
    await expect(locale(p)).toHaveValue("en",opt);
    assert.deepEqual(await activity(p),{events:[]});
    const responseDone=p.waitForResponse(r=>r.url().endsWith("/account/preferences")&&r.request().method()==="PATCH");
    release();await responseDone;
    assert.equal(routeError,undefined);
    await p.unroute(endpoint,handler);
    await expect(name(p)).toHaveValue(bBefore.display_name,opt);
    await expect(locale(p)).toHaveValue("en",opt);
    await expect(p.locator("html")).toHaveAttribute("lang","en",opt);
    assert.deepEqual(await profile(p),bBefore);
    // Real B cookie with frozen A headers: both handlers must deny before
    // business mutation, even at matching expected version.
    const rejected=await p.evaluate(async ({identity})=>{
      const headers={"content-type":"application/json","X-Expected-Account-Id":identity.accountId,"X-Expected-Subject-Id":identity.id};
      const requests=[["profile",{display_name:"Obsolete A draft"}],["preferences",{locale:"fr",expected_version:0,request_id:"wave109-obsolete-draft"}]];
      return Promise.all(requests.map(async ([resource,body])=>{
        const r=await fetch("/patchboard-private/api/account/"+resource,{method:"PATCH",headers,body:JSON.stringify(body)});
        return {status:r.status,body:await r.json()};
      }));
    },{identity:owner.identity});
    assert.deepEqual(rejected,[{status:403,body:{error:"ACCOUNT_CHANGED"}},{status:403,body:{error:"ACCOUNT_CHANGED"}}]);
    assert.deepEqual(await profile(p),bBefore);
    assert.deepEqual(await activity(p),{events:[]});
    await setName(p,bName);
    assert.equal((await profile(p)).display_name,bName);
    await locale(p).fill("de-DE");
    await p.getByRole("button",{name:"Save locale preference",exact:true}).click();
    await expect(p.getByText("Locale preference saved.",{exact:true})).toBeVisible(opt);
    const bCommitted=await profile(p);assert.equal(bCommitted.version,1);assert.equal(bCommitted.locale,"de-DE");assert.equal(bCommitted.display_name,bName);
    assert.deepEqual(mutations.at(-1),{resource:"/patchboard-private/api/account/preferences",subject:b.id,account:b.accountId,body:{locale:"de-DE",expected_version:0,request_id:mutations.at(-1).body.request_id}});
    assert.deepEqual(await preferences(p),{locale:"de-DE",version:1});
    await p.reload({waitUntil:"load"});
    await expect(name(p)).toHaveValue(bName,opt);await expect(locale(p)).toHaveValue("de-DE",opt);
    assert.deepEqual(await profile(sibling),bCommitted);assert.equal((await activity(sibling)).events.length,1);
    // Restore A through the existing disposable test passkey, not cookies.
    await logout(sibling);
    await cdp.send("WebAuthn.removeVirtualAuthenticator",auth);
    const authA=await cdp.send("WebAuthn.addVirtualAuthenticator",{options});
    await cdp.send("WebAuthn.addCredential",{...authA,credential:owner.credential});
    await sibling.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(sibling).toHaveURL(origin+"/boards",opt);
    await p.bringToFront();
    await expect.poll(async()=> (await api(p,"me")).body.accountId,opt).toBe(owner.identity.accountId);
    await expect(name(p)).toHaveValue(aName,opt);await expect(locale(p)).toHaveValue("nl-NL",opt);
    assert.deepEqual(await profile(p),aCommitted);assert.deepEqual(await activity(p),aActivity);
    await save("wave109-profile-authority-result",{sameMountedTab:true,originalPasskeyRestored:true,aBefore,aCommitted,bBefore,bCommitted,aActivity,held,rejected,mutations,oldResponseIgnored:true,independentReadback:true,reload:true,canonicalLocaleVersion:1});
    console.log("WAVE109_PROFILE_AUTHORITY_PASS");
  }finally{release();await p.unroute(endpoint).catch(()=>{});p.off("request",capture);await sibling?.close().catch(()=>{})}
}
