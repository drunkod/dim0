import assert from "node:assert/strict";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {revokeClient} from "./wave100-revoke-client.mjs";
import {deniedOldWrite,reconnectRead} from "./wave100-revoke-reader.mjs";

const opt={timeout:30000},activeOpt={timeout:6000},prefix="/patchboard-private/api/";
const observe="Observe external MCP",back="Return to assistant",unknown="Activity unknown — reconnecting";
const activeText=count=>"External MCP — applying changes ("+count+")";
const recentText="Last observed operation completed — Create canvas entity";
const mode=p=>p.getByTestId("jazz-observation-mode"),status=p=>p.getByTestId("jazz-external-activity");
const toggle=(p,label)=>mode(p).getByRole("button",{name:label,exact:true});
const ask=p=>p.getByLabel("Ask this board",{exact:true}),send=p=>p.getByRole("button",{name:"Send",exact:true});

function watch(page,board,identity,origin){
  const trace=[],requests=[],writes=[],errors=[],documents=[],presence=[];
  let epoch,seq=0;
  const request=r=>{
    const u=new URL(r.url());if(u.origin!==origin)return;
    if(r.isNavigationRequest()&&r.resourceType()==="document")documents.push(u.pathname);
    if(u.pathname===prefix+"agent-activity")requests.push({method:r.method(),board:u.searchParams.get("board_id")});
    if(r.method()==="POST"&&u.pathname===prefix+"canvas/presence"){
      try{assert.equal(r.postDataJSON().board_id,board);presence.push(board)}catch(e){errors.push(String(e))}return;
    }
    if(!["GET","HEAD","OPTIONS"].includes(r.method())&&(u.pathname.startsWith(prefix+"canvas")||u.pathname.startsWith(prefix+"assistant")))writes.push(u.pathname);
  };
  const response=r=>{
    if(new URL(r.url()).pathname!==prefix+"agent-activity")return;
    void (async()=>{
      try{
        assert.equal(r.status(),200);
        const v=await r.json();assert.equal(r.headers()["cache-control"],"no-store");
        assert.equal(await r.request().headerValue("x-expected-subject-id"),identity.id);
        assert.equal(await r.request().headerValue("x-expected-account-id"),identity.accountId);
        assert.equal(v.board_id,board);assert.ok(Number.isSafeInteger(v.seq));
        assert.ok(Object.keys(v).every(key=>["board_id","epoch","seq","status","active_count","last_tool","last_result"].includes(key)));
        if(v.epoch===epoch)assert.ok(v.seq>seq);
        seq=v.seq;epoch=v.epoch;trace.push(v);
      }catch(e){errors.push(String(e))}
    })();
  };
  page.on("request",request);page.on("response",response);
  return {trace,requests,writes,errors,documents,presence,detach(){page.off("request",request);page.off("response",response)}};
}
async function setLocale(page,tag){
  const code=await page.evaluate(async tag=>{
    const path="/patchboard-private/api/account/preferences";
    const before=await fetch(path).then(r=>r.json());
    if(before.locale===tag)return 200;
    return (await fetch(path,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({locale:tag,expected_version:before.version,request_id:crypto.randomUUID()})})).status;
  },tag);assert.equal(code,200);
}
async function keyboardToggle(page,from,to){
  const b=toggle(page,from);await expect(b).toBeEnabled(opt);await b.focus();await b.press("Enter");
  await expect(toggle(page,to)).toBeFocused(opt);
}


export async function externalRevokeProof({owner,editor,board,origin,api,authorize,connect,success,save,evidence,root}){
  const page=owner.page,controlBoard=await api(page,"boards",{title:"Wave100 quiet control"});
  assert.equal(controlBoard.status,201);const other=controlBoard.body.board_id;
  assert.notEqual(other,board);
  const external=await revokeClient({owner,editor,board,api,authorize,connect,success,root});
  let control,mainTrace,controlTrace,drained;
  const snapshots=[];
  try{
    await setLocale(page,"en");
    await page.setViewportSize({width:1440,height:900});
    await navigateStyled(page,origin+"/boards/"+board);await expect(page.locator("html")).toHaveAttribute("lang","en",opt);
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key",{exact:true}).fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();
    await expect(ask(page)).toBeEditable(opt);
    control=await page.context().newPage();
    await navigateStyled(control,origin+"/boards/"+other);
    mainTrace=watch(page,board,owner.identity,origin);controlTrace=watch(control,other,owner.identity,origin);
    await toggle(control,observe).click();await expect(status(control)).toHaveText(unknown,opt);
    await expect.poll(()=>controlTrace.trace.length,opt).toBeGreaterThan(0);
    await page.bringToFront();
    const draft="Wave100 preserved draft";
    await ask(page).fill(draft);await keyboardToggle(page,observe,back);
    await expect(status(page)).toHaveText(unknown,opt);
    const assertQuiet=async()=>{
      await expect(status(control)).toHaveText(unknown,activeOpt);
      assert.ok(controlTrace.trace.length>0&&controlTrace.trace.every(v=>v.status==="unknown"&&v.active_count===0));
      assert.ok(controlTrace.requests.every(r=>r.method==="GET"&&r.board===other));
    };
    const read=async id=>{const r=await api(page,"canvas/entity?board_id="+board+"&entity_id="+id);assert.equal(r.status,200);return r.body};
    const assertDraft=async()=>{
      await expect(ask(page)).toHaveValue(draft,opt);await expect(ask(page)).not.toBeEditable(opt);await expect(send(page)).toBeDisabled(opt);
    };
    const observeCount=async(count,after,predicate=()=>true)=>{
      await expect(status(page)).toHaveText(count?activeText(count):recentText,activeOpt);
      await expect.poll(()=>mainTrace.trace.slice(after).findLast(v=>v.active_count===count&&v.status===(count?"active":"recent")&&predicate(v))??null,activeOpt).not.toBeNull();
      const seen=mainTrace.trace.slice(after).findLast(v=>v.active_count===count&&v.status===(count?"active":"recent")&&predicate(v));
      snapshots.push(seen);return seen;
    };
    const start=mainTrace.trace.length;
    const committed=await external.begin(read);
    await observeCount(1,start);
    await external.startDisconnect();
    const deniedPending=await deniedOldWrite({origin,grant:external.grant,board,payload:external.payload});
    const pendingStart=mainTrace.trace.length;
    await observeCount(1,pendingStart);
    assert.deepEqual(external.state(),{version:1,revoked:false,leases:1,pending:1,receipts:0});
    await assertQuiet();await assertDraft();
    const releaseStart=mainTrace.trace.length;
    drained=await external.releaseAndSettle(read);
    assert.deepEqual(drained.committed,committed);
    await observeCount(0,releaseStart,v=>v.last_tool==="create_canvas_entity"&&v.last_result==="committed");
    const finalIndex=mainTrace.trace.findIndex(v=>v.seq===snapshots.at(-1).seq);
    assert.ok(finalIndex>=releaseStart);
    const deniedRevoked=await deniedOldWrite({origin,grant:external.grant,board,payload:external.payload});
    await expect(page.getByRole("button",{name:committed.payload.label.markdown,exact:true})).toBeVisible(opt);
    await expect(page.locator(".ProseMirror").getByText(committed.payload.content.markdown,{exact:true})).toBeVisible(opt);
    await page.screenshot({path:join(evidence,"diagnostics","wave100-revoke-drained.png"),animations:"disabled"});
    const deniedIds=[deniedPending.id,deniedRevoked.id];
    const reconnected=await reconnectRead({editor,board,api,authorize,connect,success,oldGrant:external.grant,committed,origin,deniedIds,payload:external.payload});
    const checkAfter=mainTrace.trace.length;
    await page.bringToFront();
    await expect.poll(()=>mainTrace.trace.length,opt).toBeGreaterThanOrEqual(checkAfter+2);
    assert.ok(mainTrace.trace.slice(finalIndex).every(v=>v.active_count===0&&v.status!=="active"));
    await expect(status(page)).not.toHaveText(activeText(1));
    await assertDraft();await assertQuiet();
    assert.deepEqual(snapshots.map(v=>v.active_count),[1,1,0]);
    const observations=mainTrace.trace.slice(start);
    const firstActive=observations.findIndex(v=>v.status==="active"&&v.active_count===1);
    assert.ok(firstActive>=0);
    const preAdmission=observations.slice(0,firstActive);
    assert.ok(preAdmission.every(v=>v.status==="unknown"&&v.active_count===0));
    const activeAndAfter=observations.slice(firstActive);
    const counts=activeAndAfter.map(v=>v.active_count);
    const compressed=counts.filter((count,i)=>i===0||count!==counts[i-1]);
    assert.deepEqual(compressed,[1,0]);
    assert.ok(activeAndAfter.every(v=>v.active_count<=1));
    const inventory=await api(page,"canvas?board_id="+board);assert.equal(inventory.status,200);assert.deepEqual(inventory.body.entities,[committed]);
    assert.deepEqual(await read(external.id),committed);
    assert.equal(reconnected.inventoryCount,1);
    await keyboardToggle(page,back,observe);await expect(ask(page)).toBeEditable(opt);await expect(ask(page)).toHaveValue(draft,opt);
    await expect(status(page)).toHaveCount(0,opt);
    const count=mainTrace.requests.length;await page.waitForTimeout(1700);assert.equal(mainTrace.requests.length,count);
    await assertQuiet();await toggle(control,back).click();
    const controlCount=controlTrace.requests.length;await control.waitForTimeout(1700);assert.equal(controlTrace.requests.length,controlCount);
    assert.deepEqual(mainTrace.errors,[]);assert.deepEqual(controlTrace.errors,[]);
    assert.deepEqual(mainTrace.writes,[]);assert.deepEqual(controlTrace.writes,[]);assert.deepEqual(mainTrace.documents,[]);assert.deepEqual(controlTrace.documents,[]);
    assert.ok(mainTrace.requests.every(r=>r.method==="GET"&&r.board===board));
    await save("diagnostics/wave100-revoke-result",{boardId:board,controlBoardId:other,stages:drained.stages,disconnectStatus:drained.disconnectStatus,grantVersion:drained.grantVersion,
      snapshots,preAdmission,observations,counts:compressed,oldPendingWriteStatus:deniedPending.status,oldRevokedWriteStatus:deniedRevoked.status,oldGrantStillDenied:reconnected.oldGrantStillDenied,
      explicitNewGrant:reconnected.explicitNewGrant,canonical:committed,inventoryCount:reconnected.inventoryCount,controlQuiet:true,draftPreserved:true,
      activeNeverReappeared:true,pollAfterExit:0,actualStatus:true,controlPolls:controlTrace.trace.length,observerPolls:mainTrace.trace.length});
    console.log("WAVE100_MCP_REVOKE_DRAIN_PASS",JSON.stringify({counts:compressed,version:committed.version,grantVersion:drained.grantVersion,oldDenied:401,oneEntity:true}));
  }catch(error){await save("diagnostics/wave100-revoke-failure",{error:String(error),snapshots,trace:mainTrace?.trace,control:controlTrace?.trace,stages:drained?.stages});throw error}
  finally{
    mainTrace?.detach();controlTrace?.detach();if(control)await control.close().catch(()=>{});
    await external.close().catch(()=>{});await setLocale(page,"en").catch(()=>{});
  }
}
