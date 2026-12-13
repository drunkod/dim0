import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {verifySession,watchSessionResponses} from "./wave52-session-proof.mjs";
import {observePrivateBoard,verifyPrivateWrite,verifyAbsentVisibilityRoute} from "./wave52-visibility-proof.mjs";

/** Reuse the same disposable server/build as noteRevisionProof. One new
 * independent passkey account joins a NEW board; the revision reader is a
 * signed-in nonmember of this board. No credentials or bearer URLs saved. */
export async function wave52InvitationProof({browser,owner,outsider,origin,api,save,diagnostics}){
  const op=owner.page,opt={timeout:30000};
  const created=await api(op,"boards",{title:"Wave52 fresh invitation"});
  assert.equal(created.status,201);const board=created.body.board_id;
  const members=async()=>{
    const result=await api(op,"members?board_id="+board);assert.equal(result.status,200);return result.body.members;
  };
  const make=async role=>{
    const result=await api(op,"invite",{board_id:board,role,reusable:true});assert.equal(result.status,201);
    const url=new URL(result.body.invite_url);
    assert.equal(url.origin,origin);assert.equal(url.pathname,"/share/join/"+board);assert.ok(url.hash.startsWith("#invite="));return {url,id:result.body.invite_id};
  };
  const viewerInvite=await make("viewer");
  const context=await browser.newContext({viewport:{width:1192,height:756},ignoreHTTPSErrors:true,serviceWorkers:"block"});
  await context.route("**/*",route=>{
    const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort();
  });
  const p=await context.newPage(),tracker=watchSessionResponses(p,origin);
  diagnostics.watch(p,"Wave52 fresh invitation account",origin);
  p.setDefaultTimeout(30000);
  // The local TLS browser proxy can exhaust Chromium's retries for a built
  // stylesheet (observed katex CSS ERR_TOO_MANY_RETRIES). Use the actual
  // same-origin GET response via Playwright's request transport for CSS only.
  // Never synthesize stylesheet bytes or intercept auth, join, or board APIs.
  const builtCss=url=>url.origin===origin&&url.pathname.startsWith("/assets/")&&url.pathname.endsWith(".css");
  const fetchBuiltCss=async route=>{
    assert.equal(route.request().method(),"GET");
    const response=await route.fetch({timeout:15000,maxRetries:2,maxRedirects:0});
    try{
      assert.equal(response.status(),200);
      assert.match(response.headers()["content-type"]??"",/^text\/css(?:;|$)/i);
      await route.fulfill({response});
    }finally{await response.dispose();}
  };
  await p.route(builtCss,fetchBuiltCss);
  await outsider.page.route(builtCss,fetchBuiltCss);
  // Start every read-only link entry from a fresh document. A fragment-only
  // redirect or a stale stylesheet must not satisfy the visual readiness gate.
  const openInvite=async(page,url)=>{
    await page.goto("about:blank");
    await navigateStyled(page,url.href);
  };
  let joins=0;
  p.on("request",r=>{if(new URL(r.url()).pathname==="/patchboard-private/api/join"&&r.method()==="POST")joins++});
  const reads=[],writes=[],stages=[];
  const read=(page,label,role,allowed)=>observePrivateBoard({page,api,board,label,role,allowed});
  const write=(page,label,allowed)=>verifyPrivateWrite({page,api,board,label,allowed});
  const roleRow=async accountId=>(await members()).find(m=>m.id===accountId);
  const signIn=()=>p.getByRole("button",{name:"Sign in",exact:true});
  const accept=()=>p.getByRole("button",{name:"Accept invitation",exact:true});
  const signOut=async()=>{
    await navigateStyled(p,origin+"/boards");
    tracker.setPhase("signing-out");
    await p.locator("main").getByRole("button",{name:"Sign out",exact:true}).click();
    await expect(p).toHaveURL(u=>u.pathname==="/signin",opt);
    tracker.setPhase("signed-out");
  };
  try{
    reads.push(await read(op,"owner","owner",true));writes.push(await write(op,"owner",true));
    reads.push(await read(outsider.page,"authenticated nonmember",null,false));writes.push(await write(outsider.page,"authenticated nonmember",false));
    const visibilityMutation=await verifyAbsentVisibilityRoute(op,board);
    assert.equal((await members()).length,1);
    await openInvite(p,viewerInvite.url);
    await expect(signIn()).toBeVisible(opt);
    await expect(p.getByText("This link grants view-only access to the board.",{exact:true})).toBeVisible(opt);
    assert.equal((await api(p,"canvas?board_id="+board)).status,401);
    assert.equal(joins,0);assert.equal((await members()).length,1);
    await signIn().click();await expect(p).toHaveURL(u=>u.pathname==="/signin",opt);
    await p.getByRole("link",{name:"Create an account",exact:true}).click();
    const cdp=await context.newCDPSession(p);await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    tracker.setPhase("clean");
    await p.getByRole("button",{name:"Create account with passkey",exact:true}).click();
    await expect(accept()).toBeVisible(opt);
    assert.equal(new URL(p.url()).pathname,"/jazz-invite/"+board);
    assert.equal(new URL(p.url()).hash,viewerInvite.url.hash);
    const clean=await verifySession(p,"clean",save);
    assert.notEqual(clean.accountId,owner.identity.accountId);assert.notEqual(clean.accountId,outsider.identity.accountId);
    assert.equal(joins,0);assert.equal((await members()).length,1);
    reads.push(await read(p,"signed-in invitee before accept",null,false));
    stages.push({stage:"direct return after signup",joins,members:1});
    await accept().click();await expect(p).toHaveURL(origin+"/boards/"+board,opt);
    assert.equal(joins,1);const initial=await roleRow(clean.accountId);assert.equal(initial.role,"viewer");assert.equal(initial.role_version,1);
    assert.equal((await members()).length,2);
    reads.push(await read(p,"viewer","viewer",true));writes.push(await write(p,"viewer",false));
    stages.push({stage:"explicit viewer acceptance",joins,members:2,roleVersion:initial.role_version});
    // Returning passkey session: same actual account, same tab, same reusable link.
    await signOut();await openInvite(p,viewerInvite.url);await expect(signIn()).toBeVisible(opt);await signIn().click();
    tracker.setPhase("returning");
    await p.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(accept()).toBeVisible(opt);assert.equal(new URL(p.url()).pathname,"/jazz-invite/"+board);
    const returning=await verifySession(p,"returning",save,clean.accountId);
    assert.equal(joins,1);assert.deepEqual(await roleRow(clean.accountId),initial);
    await accept().click();await expect(p).toHaveURL(origin+"/boards/"+board,opt);
    assert.equal(joins,2);assert.deepEqual(await roleRow(clean.accountId),initial);
    const editorInvite=await make("editor");
    await openInvite(p,editorInvite.url);await expect(accept()).toBeVisible(opt);
    assert.deepEqual(await roleRow(clean.accountId),initial);
    await accept().click();await expect(p).toHaveURL(origin+"/boards/"+board,opt);
    assert.equal(joins,3);const promoted=await roleRow(clean.accountId);assert.equal(promoted.role,"editor");assert.equal(promoted.role_version,2);
    reads.push(await read(p,"editor/member","member",true));writes.push(await write(p,"editor/member",true));
    await openInvite(p,viewerInvite.url);await expect(accept()).toBeVisible(opt);
    await accept().click();await expect(p).toHaveURL(origin+"/boards/"+board,opt);
    assert.equal(joins,4);assert.deepEqual(await roleRow(clean.accountId),promoted);assert.equal((await members()).length,2);
    const revoked=await make("viewer");
    assert.equal((await api(op,"invites/revoke",{board_id:board,invite_id:revoked.id})).status,200);
    await openInvite(outsider.page,revoked.url);
    await expect(outsider.page.getByRole("heading",{name:"This invitation isn't usable",exact:true})).toBeVisible(opt);
    assert.equal((await api(outsider.page,"join",{board_id:board,token:new URLSearchParams(revoked.url.hash.slice(1)).get("invite")})).status,404);
    reads.push(await read(outsider.page,"nonmember after revoked claim",null,false));
    assert.deepEqual(await roleRow(clean.accountId),promoted);assert.equal((await members()).length,2);
    await signOut();
    await navigateStyled(p,origin+"/signin?next="+encodeURIComponent("/boards/"+board));
    tracker.setPhase("returning");
    await p.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(p).toHaveURL(origin+"/boards/"+board,opt);
    assert.equal(joins,4);assert.deepEqual(await roleRow(clean.accountId),promoted);
    stages.push({stage:"upgrade then viewer replay and revoked refusal; ordinary board return",joins,members:2,roleVersion:promoted.role_version});
    await save("wave52-invitation-result",{directReturn:true,zeroJoinBeforeAccept:true,anonymousPreview:true,roleUpgradeOnly:true,reusableReplay:true,revokedDenied:true,stages});
    await save("wave52-session-result",{clean:clean.observation,returning:returning.observation,sameAccount:true,observedMeStatuses:tracker.responses,server500Observed:tracker.responses.includes(500)});
    await save("wave52-visibility-result",{reads,writes,unversionedVisibilityMutationStatus:visibilityMutation,privateDefaultPreserved:true});
    assert.ok(!tracker.responses.includes(500),"Actual me 500 observed; do not claim clean session acceptance");
    console.log("WAVE52_INVITATION_SESSION_VISIBILITY_PASS");
  }catch(error){
    await diagnostics.failure("Wave52 invitation session",error).catch(()=>{});
    throw error;
  }finally{tracker.stop();await outsider.page.unroute(builtCss,fetchBuiltCss);await context.close();}
}
