import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {compareFolderPdfRows,compareFolderPdfTail} from "./wave126-folder-pdf-comparison.mjs";

/** Reuse the real application's frozen requests, never manufacture a receipt. */
export async function resumeFolderPdfBody({getPage,restart,dir,boardId,first,firstBytes,receipt,readState,card,promote,canonical,originalRows,noteId,editedBody,editedCaption,secondEdit,threadId,markAction,opt,endpoint,verifyPath}){
  const tailPath=endpoint+"/reconcile";
  const replays=[],tails=[],verifications=[];
  let error,tailBytes,lostReceipt,tailReplay,replayResponse,verified;
  const guard=fn=>async route=>{try{await fn(route)}catch(e){error=e;await route.abort().catch(()=>{})}};
  const watchInitial=()=>getPage().route(endpoint,guard(async route=>{
    assert.equal(route.request().postData(),firstBytes);replays.push(route.request().postDataJSON());
    const response=await route.fetch();assert.equal(response.status(),200);
    replayResponse=await response.json();assert.deepEqual(replayResponse,{...receipt.body,replayed:true});
    await route.fulfill({response});
  }));
  const resume=async()=>{await card().hover();await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);await promote()};
  markAction("Wave126 restart after initial acknowledgement loss");
  await restart();await navigateStyled(getPage(),dir);
  const reopened=await readState();assert.equal(reopened.board.kind,"local-only");assert.deepEqual(reopened.sync.jazzAdoption.initial,first);
  await watchInitial();
  await getPage().route(tailPath,guard(async route=>{
    assert.equal(tails.length,0);tailBytes=route.request().postData();tails.push(route.request().postDataJSON());
    const response=await route.fetch();assert.equal(response.status(),200);lostReceipt=await response.json();assert.equal(lostReceipt.replayed,false);
    await route.abort("failed");
  }));
  await resume();await expect(getPage().getByRole("alert")).toBeVisible(opt);if(error)throw error;
  assert.ok(lostReceipt);assert.deepEqual(replays,[first]);assert.equal(tails.length,1);
  const tail=tails[0],pending=await readState();
  assert.equal(pending.board.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.pending.command,tail);
  compareFolderPdfTail(first,tail,noteId,editedBody,editedCaption,secondEdit);
  assert.equal(lostReceipt.capturedSeq,tail.capturedSeq);
  const committed=await canonical();compareFolderPdfRows(originalRows,committed,noteId,editedBody,editedCaption,secondEdit);
  markAction("Wave126 restart after committed tail acknowledgement loss");
  await restart();await navigateStyled(getPage(),dir);
  assert.deepEqual((await readState()).sync,pending.sync);assert.equal((await readState()).board.kind,"local-only");
  await watchInitial();
  await getPage().route(tailPath,guard(async route=>{
    assert.equal(route.request().postData(),tailBytes);tails.push(route.request().postDataJSON());
    const response=await route.fetch();assert.equal(response.status(),200);tailReplay=await response.json();
    await route.fulfill({response});
  }));
  await getPage().route(verifyPath,guard(async route=>{
    const req=route.request();assert.equal(req.postData(),firstBytes);
    const fence={seq:await req.headerValue("x-adoption-captured-seq"),hash:await req.headerValue("x-adoption-snapshot-hash")};
    assert.deepEqual(fence,{seq:String(tail.capturedSeq),hash:lostReceipt.snapshotHash});verifications.push(fence);
    const response=await route.fetch();assert.equal(response.status(),200);verified=await response.json();await route.fulfill({response});
  }));
  try{
    await resume();await expect(getPage()).toHaveURL(dir+"/"+boardId,opt);if(error)throw error;
    assert.deepEqual(replays,[first,first]);assert.deepEqual(tails,[tail,tail]);
    assert.deepEqual(tailReplay,{...lostReceipt,replayed:true});
    assert.deepEqual(verifications,[{seq:String(tail.capturedSeq),hash:lostReceipt.snapshotHash}]);
    assert.deepEqual(verified,{boardId,verified:true,documentCount:2,threadId});
    assert.deepEqual(await canonical(),committed);
    return {tail,lostReceipt,tailReplay,verified,verifications,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,profileRestarts:2};
  }finally{
    await getPage().unroute(endpoint).catch(()=>{});await getPage().unroute(tailPath).catch(()=>{});await getPage().unroute(verifyPath).catch(()=>{});
  }
}
