import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {join} from "node:path";
import {navigateStyled} from "../../../web/test/helpers/styled-navigation.mjs";
const require=createRequire(new URL("../../../web/package.json",import.meta.url));
const {chromium,expect}=require("@playwright/test");
const api="/patchboard-private/api/",opt={timeout:30000};
const unknown="Activity unknown — reconnecting",activeText="External MCP — applying changes (1)";
const recentText=tool=>"Last observed operation completed — "+(tool==="create_canvas_entity"?"Create canvas entity":"Update canvas entity");
export async function openHeliumObserver({server,evidence}){
  const {origin,board,actor,subject}=server;
  const browser=await chromium.launch({headless:false,executablePath:"/Applications/Helium.app/Contents/MacOS/Helium",
    args:["--no-first-run","--no-default-browser-check","--disable-background-networking"]});
  const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"});
  // Same restriction as the existing browser harness. This continues real
  // same-origin requests; it never fulfills, rewrites or fabricates a status.
  await context.route("**/*",route=>{
    const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort();
  });
  await context.addCookies([server.cookie]);
  const page=await context.newPage();
  const status=()=>page.getByTestId("jazz-external-activity");
  const mode=()=>page.getByTestId("jazz-observation-mode");
  const trace=[],requests=[],errors=[],nativeWrites=[],presenceRequests=[],navigations=[],documentRequests=[],streams=[];
  let observing=false,lastSeq=0,lastEpoch,readyDocumentCount=0,readyNavigationCount=0;
  page.on("framenavigated",f=>{if(f===page.mainFrame())navigations.push(f.url())});
  page.on("request",r=>{
    const u=new URL(r.url());
    if(r.isNavigationRequest()&&r.resourceType()==="document"&&r.frame()===page.mainFrame())documentRequests.push(u.href);
    if(u.origin!==origin)return;
    if(u.pathname===api+"agent-activity")requests.push({method:r.method(),board:u.searchParams.get("board_id")});
    if(u.pathname===api+"canvas/stream")streams.push(u.searchParams.get("board_id"));
    // The existing presence endpoint updates only volatile collaborator awareness.
    // Record it independently; never exempt another canvas or assistant write.
    if(r.method()==="POST"&&u.pathname===api+"canvas/presence"){
      try{assert.equal(r.postDataJSON().board_id,board);presenceRequests.push({method:r.method(),board});}
      catch(e){errors.push("Invalid presence scope: "+String(e))}
      return;
    }
    if(r.method()==="POST"&&(u.pathname.startsWith(api+"canvas/")||u.pathname===api+"canvas"||u.pathname===api+"assistant-model/complete"))nativeWrites.push(u.pathname);
  });
  page.on("response",r=>{
    if(new URL(r.url()).pathname!==api+"agent-activity")return;
    if(!r.ok()){trace.push({http:r.status()});return}
    void (async()=>{
      try{
        const v=await r.json();assert.equal(r.headers()["cache-control"],"no-store");
        assert.equal(await r.request().headerValue("x-expected-subject-id"),subject);
        assert.equal(await r.request().headerValue("x-expected-account-id"),actor);
        assert.equal(v.board_id,board);assert.ok(Number.isSafeInteger(v.seq));
        assert.ok(Object.keys(v).every(k=>["board_id","epoch","seq","status","active_count","last_tool","last_result"].includes(k)));
        if(v.epoch===lastEpoch)assert.ok(v.seq>lastSeq);
        lastEpoch=v.epoch;lastSeq=v.seq;
        trace.push(v);
      }catch(e){errors.push(String(e))}
    })();
  });
  const read=path=>page.evaluate(async path=>{const r=await fetch("/patchboard-private/api/"+path,{credentials:"same-origin",cache:"no-store"});return {status:r.status,body:await r.json()}},path);
  const screenshot=label=>page.screenshot({path:join(evidence,"wave82-"+label+".png"),animations:"disabled"});
  const enter=async()=>{
    await expect(mode().getByRole("button",{name:"Observe external MCP",exact:true})).toBeEnabled(opt);
    await mode().getByRole("button",{name:"Observe external MCP",exact:true}).click();
    observing=true;
    await expect(status()).toBeVisible(opt);
  };
  const leave=async()=>{
    await mode().getByRole("button",{name:"Return to assistant",exact:true}).click();
    observing=false;await expect(status()).toHaveCount(0,opt);
  };
  const latest=async predicate=>{
    await expect.poll(()=>trace.findLast(v=>predicate(v))??null,opt).not.toBeNull();
    return trace.findLast(v=>predicate(v));
  };
  const assertStable=()=>{
    assert.deepEqual(errors,[]);assert.deepEqual(nativeWrites,[]);
    // Router same-document events are not document reloads. Initial
    // styled navigation can also retry a read-only page before readiness.
    assert.equal(documentRequests.length,readyDocumentCount,"new main-frame document request after readiness");
    assert.equal(page.url(),origin+"/boards/"+board,"board route changed");
    assert.ok(navigations.slice(readyNavigationCount).every(u=>u===origin+"/boards/"+board),"observer left board");
    assert.ok(requests.every(r=>r.method==="GET"&&r.board===board));
  };
  try{
    await navigateStyled(page,origin+"/boards/"+board);
    const me=await read("me");assert.equal(me.status,200);assert.equal(me.body.id,subject);assert.equal(me.body.accountId,actor);
    await expect(page.getByRole("button",{name:"Share this board",exact:true})).toBeVisible(opt);
    await expect.poll(()=>streams.includes(board),opt).toBe(true);
    await expect(mode().getByRole("button",{name:"Observe external MCP",exact:true})).toBeEnabled(opt);
    assert.equal(requests.length,0);
    readyDocumentCount=documentRequests.length;readyNavigationCount=navigations.length;
    assert.ok(readyDocumentCount>=1);
    assert.equal(page.url(),origin+"/boards/"+board);
    await enter();
    await expect(status()).toHaveText(unknown,opt);
    const empty=await latest(v=>v.status==="unknown"&&v.active_count===0);
    assert.equal(empty.board_id,board);
    let initialCount=trace.length;
    return {page,trace,requests,errors,nativeWrites,presenceRequests,navigations,documentRequests,readyDocumentCount,readyNavigationCount,streams,empty,enter,leave,status,screenshot,latest,assertStable,read,
      async initialUnknown(){await expect(status()).toHaveText(unknown,opt);assert.equal(trace.filter(v=>v.status==="active").length,0)},
      async active(tool){
        const since=initialCount;
        await expect(status()).toHaveText(activeText,{timeout:8000});
        await expect.poll(()=>trace.slice(since).some(v=>v.status==="active"&&v.active_count===1),{timeout:3000}).toBe(true);
        const row=trace.slice(since).findLast(v=>v.status==="active"&&v.active_count===1);
        await screenshot(tool+"-active");initialCount=trace.length;assertStable();return row;
      },
      async recent(tool){
        await expect(status()).toHaveText(recentText(tool),opt);
        await expect.poll(()=>trace.slice(initialCount).some(v=>v.status==="recent"&&v.active_count===0&&v.last_tool===tool&&v.last_result==="committed"),opt).toBe(true);
        const row=trace.slice(initialCount).findLast(v=>v.status==="recent"&&v.last_tool===tool&&v.last_result==="committed");
        await screenshot(tool+"-recent");initialCount=trace.length;assertStable();return row;
      },
      async canvasRow(id,title,body){
        await expect(page.getByRole("button",{name:title,exact:true})).toBeVisible(opt);
        await expect(page.locator(".ProseMirror").getByText(body,{exact:true})).toBeVisible(opt);
        const response=await read("canvas?board_id="+board);assert.equal(response.status,200);
        const row=response.body.entities.find(e=>e.id===id);assert.ok(row);assertStable();
        await screenshot("canvas-v"+row.version);return row;
      },
      async close(){await context.close();await browser.close()}};
  }catch(e){await context.close().catch(()=>{});await browser.close().catch(()=>{});throw e}
}
