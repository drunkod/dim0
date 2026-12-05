import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function wave75NewsletterMapifyProof({owner,board,origin,api,save,fixture,state}){
  const p=owner.page,a=owner.identity.accountId,opt={timeout:30000},root=origin+"/subscriptions",topic="Wave75 managed Mapify topic";
  const button=(name,scope=p)=>scope.getByRole("button",{name,exact:true});
  const read=async path=>{
    const r=await p.request.get(origin+"/patchboard-private/api/"+path,{headers:{"x-expected-account-id":a}});
    assert.equal(r.status(),200);return r.json();
  };
  const snapshot=async b=>{
    const r=await api(p,"canvas?board_id="+b);assert.equal(r.status,200);
    return r.body.entities.sort((a,b)=>a.id.localeCompare(b.id));
  };
  await navigateStyled(p,root);await button("Create").click();
  const create=p.getByRole("dialog");await create.getByLabel("Topic",{exact:true}).fill(topic);
  await create.getByLabel("Description (optional)",{exact:true}).fill("Controlled Wave75 article");
  await button("Create",create).click();await expect(create).toHaveCount(0,opt);
  const card=p.locator("button[title]").filter({hasText:topic});await expect(card).toBeVisible(opt);
  const sub=(await read("subscriptions")).subscriptions.find(r=>r.label.markdown===topic).id;
  const list=()=>read("subscriptions/newsfeeds?subscription_id="+sub);
  await expect.poll(async()=> (await list()).issues.map(r=>r.status),opt).toEqual(["ready"]);
  const issueId=(await list()).issues[0].id;
  const article=(await read("subscriptions/newsfeeds/read?subscription_id="+sub+"&issue_id="+issueId)).issue.content.markdown;
  assert.ok(article.trim());assert.equal(fixture.calls.length,1);
  const articleUrl=root+"/"+sub+"/newsfeeds/"+issueId;
  await navigateStyled(p,articleUrl);await expect(button("Mapify")).toBeVisible(opt);
  const other=await api(p,"boards",{title:"Wave75 unrelated board"});assert.equal(other.status,201);
  const otherBoard=other.body.board_id,otherBefore=await snapshot(otherBoard),before=await snapshot(board);
  const inferenceBefore=state.calls.length;
  const destination=async()=>{
    await button("Mapify").click();
    const dialog=p.getByRole("dialog",{name:"Mapify"});
    const picker=dialog.getByRole("combobox",{name:"Destination board",exact:true});
    await expect(picker).toBeEnabled(opt);await picker.selectOption(board);
    return dialog;
  };
  let dialog=await destination();await expect(button("Mapify",dialog)).toBeEnabled(opt);
  await button("Cancel",dialog).click();assert.deepEqual(await snapshot(board),before);assert.equal(state.calls.length,inferenceBefore);
  state.available=false;
  dialog=await destination();
  await expect(dialog.getByText("Mapify requires an available managed model.",{exact:true})).toBeVisible(opt);
  await expect(button("Mapify",dialog)).toBeDisabled(opt);
  await button("Cancel",dialog).click();assert.deepEqual(await snapshot(board),before);assert.equal(state.calls.length,inferenceBefore);
  state.available=true;
  state.reply=body=>{
    assert.deepEqual(body.tools?.map(t=>t.function.name),["plan_answer_diagram"]);
    assert.ok(body.messages.some(m=>m.role==="user"&&m.content===article));
    const plan={nodes:[{id:"a",title:"Wave75 article root",markdown:"Headlines"},{id:"b",title:"Wave75 article branch",markdown:"Source findings"}],
      links:[{source:"a",target:"b",label:"covers"}]};
    return {role:"assistant",content:null,tool_calls:[{id:"wave75-plan",type:"function",function:{name:"plan_answer_diagram",arguments:JSON.stringify(plan)}}]};
  };
  dialog=await destination();await expect(button("Mapify",dialog)).toBeEnabled(opt);
  const endpoint="**/patchboard-private/api/canvas/create-answer-diagram";
  let original,receipt;
  await p.route(endpoint,async route=>{
    original=route.request().postDataJSON();assert.equal(original.board_id,board);
    const response=await route.fetch();
    try{assert.equal(response.status(),200);receipt=await response.json();assert.equal(receipt.replayed,false);await route.abort("failed");}
    finally{await response.dispose();}
  },{times:1});
  await button("Mapify",dialog).click();
  await expect(dialog.getByText("Could not create or confirm newsletter map. Retry the same action.",{exact:true})).toBeVisible(opt);
  assert.ok(original);assert.ok(receipt);assert.equal(state.calls.length,inferenceBefore+1);
  const committed=await snapshot(board);
  const fresh=committed.filter(r=>!before.some(old=>old.id===r.id));
  assert.equal(fresh.filter(r=>r.kind==="node").length,2);assert.equal(fresh.filter(r=>r.kind==="link").length,1);
  assert.deepEqual(fresh.map(r=>r.id).sort(),receipt.entities.map(r=>r.id).sort());
  assert.ok(fresh.every(r=>r.version===1&&r.updatedBy===a));
  await button("Cancel",dialog).click();state.available=false;
  dialog=await destination();await expect(button("Mapify",dialog)).toBeEnabled(opt);
  const replayResponse=p.waitForResponse(r=>r.url().endsWith("/canvas/create-answer-diagram")&&r.request().method()==="POST");
  await button("Mapify",dialog).click();
  const replay=await replayResponse;assert.equal(replay.status(),200);
  assert.deepEqual(replay.request().postDataJSON(),original);
  assert.deepEqual(await replay.json(),{...receipt,replayed:true});
  await expect(p.getByText("Newsletter map created",{exact:true})).toBeVisible(opt);
  assert.equal(state.calls.length,inferenceBefore+1);
  assert.deepEqual(await snapshot(board),committed);assert.deepEqual(await snapshot(otherBoard),otherBefore);
  for(const old of before)assert.deepEqual(committed.find(r=>r.id===old.id),old);
  await save("wave75-newsletter-mapify-result",{subscriptionId:sub,issueId,boardId:board,createdIds:fresh.map(r=>r.id),
    exactArticle:true,selectedWritableBoard:true,canceledNoWrite:true,unconfiguredNoWrite:true,onePlanningCall:true,lostResponseReplay:true,
    replayWithoutManagedAvailability:true,identicalRequest:true,noDuplicates:true,unrelatedBoardUnchanged:true,controlledNewsletterPipeline:true,controlledModelTransport:true,liveProvider:false,independentExternalMcp:false});
  console.log("WAVE75_NEWSLETTER_MAPIFY_PASS");
}
