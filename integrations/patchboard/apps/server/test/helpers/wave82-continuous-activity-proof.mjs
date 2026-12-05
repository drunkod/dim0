import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {getCanvasEntity} from "../../src/canvas-entity-service.ts";
import {outstandingMcpWrites} from "../../src/account-adapters/grant-write-drain.ts";
import {createLocalActivityServer} from "./wave82-local-activity-server.mjs";
import {openHeliumObserver} from "./wave82-helium-activity-observer.mjs";
import {actualActivityWrites} from "./wave82-actual-activity-writes.mjs";
import {createRequire} from "node:module";
const {expect}=createRequire(new URL("../../../web/package.json",import.meta.url))("@playwright/test");
const opt={timeout:30000};
export async function continuousActivityProof(fixture){
  const dist=process.env.DIM0_WAVE82_ACTIVITY_DIST,evidence=process.env.DIM0_WAVE82_ACTIVITY_EVIDENCE;
  assert.ok(dist&&evidence&&dist.startsWith("/")&&evidence.startsWith("/"));
  await mkdir(evidence,{recursive:true});
  const server=await createLocalActivityServer({...fixture,dist});
  let observer,stage="browser startup",writes;
  const save=(name,data)=>writeFile(join(evidence,name+".json"),JSON.stringify(data,null,2)+"\n");
  try{
    observer=await openHeliumObserver({server,evidence});
    stage="real callbacks and live canvas";
    writes=await actualActivityWrites({fixture,server,observer});
    await save("callback-canvas-result",writes.rows);
    stage="exit stops polling";
    await observer.leave();
    const count=observer.requests.length;
    await observer.page.waitForTimeout(3300);
    assert.equal(observer.requests.length,count);
    await observer.enter();
    await expect.poll(()=>observer.requests.length,opt).toBeGreaterThan(count);
    const last=await observer.latest(v=>v.epoch===writes.rows.at(-1).recent.epoch);
    const oldEpoch=last.epoch;
    stage="actual backend instance stop";
    await server.stop();
    await expect(observer.status()).toHaveText("Activity unknown — reconnecting",opt);
    await observer.screenshot("backend-unavailable");
    const boundary=observer.trace.length;
    stage="reopen same Jazz store and new tracker";
    await server.reopen();
    const fresh=await observer.latest(v=>v.epoch&&v.epoch!==oldEpoch);
    assert.equal(fresh.status,"unknown");assert.equal(fresh.active_count,0);
    await expect(observer.status()).toHaveText("Activity unknown — reconnecting",opt);
    await expect.poll(()=>observer.trace.slice(boundary).filter(v=>v.epoch===fresh.epoch).length,opt).toBeGreaterThanOrEqual(2);
    assert.ok(observer.trace.slice(boundary).filter(v=>v.epoch).every(v=>v.epoch===fresh.epoch&&v.status!=="active"));
    assert.deepEqual(await getCanvasEntity(server.db,server.board,server.actor,writes.id),writes.canonical);
    const reopened=await observer.canvasRow(writes.id,"Wave82 live update","Wave82 callback updated body");
    assert.deepEqual(reopened,writes.canonical);
    await observer.screenshot("restarted-unknown");
    await observer.leave();const finalCount=observer.requests.length;
    await observer.page.waitForTimeout(3300);assert.equal(observer.requests.length,finalCount);
    observer.assertStable();
    assert.equal(outstandingMcpWrites(fixture.sql,fixture.grant.id),0);
    assert.equal(fixture.sql.prepare("SELECT COUNT(*) AS n FROM patchboard_oauth_grant").get().n,1);
    const result={board:server.board,actor:server.actor,rows:writes.rows,oldEpoch,newEpoch:fresh.epoch,
      statuses:observer.trace,requests:observer.requests.length,streamRequests:observer.streams.length,
      presenceRequests:observer.presenceRequests.length,nativeEntityOrModelWrites:observer.nativeWrites.length,
      mainFrameDocumentRequestsAfterReady:observer.documentRequests.length-observer.readyDocumentCount,initialDocumentRequests:observer.readyDocumentCount,
      pollAfterExit:0,pollAfterRestartExit:0,canonicalAfterRestart:true,noBrowserReload:true,actualStatusRoute:true,actualCallbacks:true,realJazz:true,
      serverInstanceRestart:true,independentProcessRestart:false,externalOAuthClient:false,newGrant:false,liveProvider:false,russianQualified:false};
    await save("wave82-continuous-result",result);
    console.log("WAVE82_CONTINUOUS_ACTIVITY_PASS "+JSON.stringify({board:server.board,rows:writes.rows.map(r=>r.canonical),activeCounts:writes.rows.map(r=>r.active.active_count),recent:writes.rows.map(r=>r.recent.last_result),newEpoch:fresh.epoch,pollAfterExit:0,canonicalAfterRestart:true,realStatus:true,newGrant:false}));
  }catch(error){
    await save("wave82-continuous-failure",{stage,error:String(error),trace:observer?.trace??[],requests:observer?.requests??[],nativeWrites:observer?.nativeWrites??[],presenceRequests:observer?.presenceRequests??[],navigations:observer?.navigations??[],documentRequests:observer?.documentRequests??[],readyDocumentCount:observer?.readyDocumentCount??null,errors:observer?.errors??[],rows:writes?.rows??[]});
    await observer?.screenshot("failure").catch(()=>{});
    throw error;
  }finally{await observer?.close().catch(()=>{});await server.close()}
}
