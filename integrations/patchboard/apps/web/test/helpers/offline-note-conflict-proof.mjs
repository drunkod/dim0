import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Prove a real two-writer Markdown conflict preserves its local draft across restarts. */
export async function runOfflineNoteConflictProof({owner,editor,board,origin,api,authorize,connect,success,save,evidence,restartOwner}){
  const options={timeout:30000},noteId=randomUUID();
  const title="Offline conflict fixture",initialBody="Original common body";
  const ownerDraft="Owner offline draft retained",editorBody="Editor committed competing body";
  const boardUrl=origin+"/boards/"+board,fixture=noteId;
  const traces=[],requests=new Map();
  let clipboardResult={available:false,verified:false};
  let stage="invite independent editor",baseline,remote,originalRow,conflictRow,ownerClient,editorClient,error;

  const observe=(person,who)=>{
    person.page.on("request",request=>{
      const path=new URL(request.url()).pathname;
      if(request.method()!=="POST"||!/^\/patchboard-private\/api\/canvas\/(patch|update)$/.test(path))return;
      let payload;
      try{payload=request.postDataJSON();}catch{return;}
      if(payload.entity_id!==fixture)return;
      const entry={who,stage,path,payload:structuredClone(payload),at:new Date().toISOString()};
      requests.set(request,entry);traces.push(entry);
    });
    person.page.on("response",response=>{
      const entry=requests.get(response.request());
      if(entry)entry.status=response.status();
    });
  };
  observe(owner,"owner");observe(editor,"editor");

  const canvas=async person=>{
    const result=await api(person.page,"canvas?board_id="+board);
    assert.equal(result.status,200);
    return result.body;
  };
  const readJournal=async page=>page.evaluate(async({boardId,accountId,entityId})=>{
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open("dim0");request.onerror=()=>reject(request.error);request.onsuccess=()=>resolve(request.result);
    });
    try{
      const rows=await new Promise((resolve,reject)=>{
        const tx=db.transaction("jazz_note_outbox","readonly");
        const request=tx.objectStore("jazz_note_outbox").index("by-account-board")
          .getAll(IDBKeyRange.only(JSON.stringify([accountId,boardId])));
        request.onsuccess=()=>resolve(request.result.filter(row=>row.entityId===entityId));
        request.onerror=()=>reject(request.error);
      });
      return rows.sort((a,b)=>a.expectedVersion-b.expectedVersion);
    }finally{db.close();}
  },{boardId:board,accountId:owner.identity.accountId,entityId:fixture});
  const readOwnerEntity=async()=>success(await ownerClient.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:fixture}}));
  const readEditorEntity=async()=>success(await editorClient.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:fixture}}));
  const open=async person=>{
    await navigateStyled(person.page,boardUrl+"?center="+fixture);
    await expect(person.page.getByRole("button",{name:title,exact:true})).toBeVisible(options);
    await expect(person.page.locator(".ProseMirror").getByText(initialBody,{exact:true})).toBeVisible(options);
  };
  const attachOwnerTrace=page=>{
    page.on("request",request=>{
      const path=new URL(request.url()).pathname;
      if(request.method()!=="POST"||!/^\/patchboard-private\/api\/canvas\/(patch|update)$/.test(path))return;
      let payload;
      try{payload=request.postDataJSON();}catch{return;}
      if(payload.entity_id!==fixture)return;
      const entry={who:"owner-restart",stage,path,payload:structuredClone(payload),at:new Date().toISOString()};
      requests.set(request,entry);traces.push(entry);
    });
    page.on("response",response=>{
      const entry=requests.get(response.request());if(entry)entry.status=response.status();
    });
  };
  const settledRemote=async()=>{
    await expect.poll(async()=>{
      const entity=await readEditorEntity();
      return entity.version===baseline.version+1&&entity.updatedBy===editor.identity.accountId&&entity.payload.content.markdown===editorBody;
    },options).toBe(true);
    remote=await readEditorEntity();
  };
  const assertStableConflict=async(page,expected)=>{
    const rows=await readJournal(page);
    assert.equal(rows.length,1,"The account-scoped conflict journal must contain exactly one row");
    assert.deepEqual(rows[0],expected,"The durable conflict row changed across restart");
    assert.equal(rows[0].state,"conflict");
    await expect(page.locator(".ProseMirror").getByText(ownerDraft,{exact:true})).toBeVisible(options);
    await expect(page.getByText(/Editing suspended\. Another editor changed this note first\./).first()).toBeVisible(options);
    await expect(page.getByRole("button",{name:"Copy local draft",exact:true})).toBeVisible(options);
    return rows[0];
  };
  const replaceBody=async(editor,text)=>{
    await editor.click();
    await editor.press("ControlOrMeta+a");
    await editor.press("Backspace");
    await expect(editor).toHaveText("",options);
    await editor.fill(text);
    await expect(editor).toHaveText(text,options);
    await editor.press("Escape");
  };
  const assertNoWrites=entries=>assert.deepEqual(entries.filter(entry=>entry.path.endsWith("/update")),[],"A conflicted note must not fall back to canvas/update");

  try{
    assert.notEqual(owner.identity.accountId,editor.identity.accountId,"Writer accounts must be independent");
    const invitation=await api(owner.page,"invite",{board_id:board,role:"editor"});
    assert.equal(invitation.status,201);
    const token=new URL(invitation.body.invite_url).searchParams.get("invite");assert.ok(token);
    assert.equal((await api(editor.page,"join",{board_id:board,token})).status,200);
    assert.equal((await canvas(editor)).role,"member");
    ownerClient=await connect(await authorize(owner,board,"board:read board:write","Offline conflict owner"));
    editorClient=await connect(await authorize(editor,board,"board:read board:write","Offline conflict editor"));

    stage="create and independently read common baseline";
    success(await ownerClient.callTool({name:"write_note",arguments:{board_id:board,id:fixture,title,markdown:initialBody,note_type:"sheet",x:100,y:100}}));
    baseline=await readEditorEntity();
    assert.equal(baseline.id,fixture);assert.equal(baseline.payload.label.markdown,title);
    assert.equal(baseline.payload.content.markdown,initialBody);assert.equal(baseline.updatedBy,owner.identity.accountId);
    await open(owner);await open(editor);

    stage="owner journals draft offline before SPA navigation";
    await owner.page.getByTitle("Double-click to edit",{exact:true}).dblclick();
    const ownerEditor=owner.page.locator(".ProseMirror[contenteditable=true]");
    await expect(ownerEditor).toBeVisible(options);
    await owner.page.context().setOffline(true);
    await replaceBody(ownerEditor,ownerDraft);
    await owner.page.evaluate(()=>{
      window.history.pushState({},"","/boards");window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect.poll(()=>owner.page.url(),options).toBe(origin+"/boards");
    await expect.poll(async()=>readJournal(owner.page),options).toMatchObject([
      {entityId:fixture,expectedVersion:baseline.version,state:"pending",patch:{content_markdown:ownerDraft}},
    ]);
    const pending=await readJournal(owner.page);
    assert.equal(pending.length,1);originalRow=pending[0];
    assert.equal(originalRow.expectedVersion,baseline.version);
    assert.deepEqual(originalRow.patch,{content_markdown:ownerDraft});
    assert.equal(typeof originalRow.requestId,"string");assert.ok(originalRow.requestId.length>0);
    assert.ok(originalRow.requestId.trim().length>0);
    const common=await readEditorEntity();assert.deepEqual(common,baseline);

    stage="independent editor commits competing body while owner stays offline";
    await editor.page.getByTitle("Double-click to edit",{exact:true}).dblclick();
    const editorBodyInput=editor.page.locator(".ProseMirror[contenteditable=true]");
    await replaceBody(editorBodyInput,editorBody);
    await settledRemote();
    assert.equal(remote.updatedBy,editor.identity.accountId);
    assert.equal(remote.payload.content.markdown,editorBody);
    assert.equal(remote.version,baseline.version+1);
    assert.deepEqual(await readOwnerEntity(),remote);

    stage="restart owner profile and observe real patch conflict";
    assert.equal(owner.page.url(),origin+"/boards");
    await owner.page.context().setOffline(false);
    const restarted=await restartOwner(owner);owner.page=restarted;
    attachOwnerTrace(restarted);
    await navigateStyled(restarted,boardUrl+"?center="+fixture);
    await expect(restarted.getByRole("button",{name:title,exact:true})).toBeVisible(options);
    await expect.poll(()=>traces.filter(entry=>entry.who==="owner-restart"&&entry.path.endsWith("/patch")&&entry.status!==undefined),options).toHaveLength(1);
    const rejected=traces.find(entry=>entry.who==="owner-restart"&&entry.path.endsWith("/patch")&&entry.status!==undefined);
    assert.equal(rejected.status,409,"Expected the real server patch endpoint to reject the stale owner revision");
    assert.deepEqual(rejected.payload,{board_id:board,entity_id:fixture,expected_version:baseline.version,request_id:originalRow.requestId,field_patch:{content_markdown:ownerDraft}});
    await expect.poll(async()=>readJournal(restarted),options).toMatchObject([
      {entityId:fixture,expectedVersion:baseline.version,state:"conflict",requestId:originalRow.requestId,patch:{content_markdown:ownerDraft}},
    ]);
    conflictRow=(await readJournal(restarted))[0];
    assert.equal(conflictRow.state,"conflict");
    const {state:_state,...rowExceptState}=conflictRow;
    const {state:_pendingState,...originalExceptState}=originalRow;
    assert.deepEqual(rowExceptState,originalExceptState,"Conflict transition must preserve the immutable request fields");
    assertNoWrites(traces.filter(entry=>entry.who==="owner-restart"));
    await assertStableConflict(restarted,conflictRow);
    assert.deepEqual(await readEditorEntity(),remote,"Conflict must not overwrite the canonical remote revision");

    stage="explicitly copy local draft and capture recovery evidence";
    const copyButton=restarted.getByRole("button",{name:"Copy local draft",exact:true});
    await copyButton.click();
    try{
      await expect.poll(()=>restarted.evaluate(()=>navigator.clipboard.readText()),{timeout:3000}).not.toBe("");
      const copied=await restarted.evaluate(()=>navigator.clipboard.readText());
      clipboardResult={available:true,verified:copied.includes(ownerDraft)&&copied.includes(fixture),containsDraft:copied.includes(ownerDraft),containsNoteId:copied.includes(fixture)};
    }catch{
      clipboardResult={available:false,verified:false};
    }
    if(clipboardResult.available)assert.equal(clipboardResult.verified,true,"Explicit Copy local draft action must copy a recoverable draft");
    await restarted.screenshot({path:join(evidence,"offline-note-conflict.png"),animations:"disabled"});

    stage="second same-profile restart preserves conflict without retries";
    await restarted.goto(origin+"/boards");
    await expect.poll(()=>restarted.url(),options).toBe(origin+"/boards");
    const second=await restartOwner(owner);owner.page=second;
    const secondStart=traces.length;
    attachOwnerTrace(second);
    await navigateStyled(second,boardUrl+"?center="+fixture);
    await expect(second.getByRole("button",{name:title,exact:true})).toBeVisible(options);
    await assertStableConflict(second,conflictRow);
    const secondStarted=Date.now();
    while(Date.now()-secondStarted<3600)await second.waitForTimeout(250);
    const afterRestart=traces.slice(secondStart);
    assert.equal(afterRestart.filter(entry=>entry.who==="owner-restart"&&["/patch","/update"].some(path=>entry.path.endsWith(path))).length,0,"Blocked conflict retried after second restart");
    assert.deepEqual(await readJournal(second),[conflictRow]);
    assert.deepEqual(await readEditorEntity(),remote);

    stage="online offline-online cycle does not force rebase or retry";
    const cycleStart=traces.length;
    await second.context().setOffline(true);await second.context().setOffline(false);
    const cycleAt=Date.now();
    while(Date.now()-cycleAt<3600){await second.waitForTimeout(250);}
    const onlineCycle=traces.slice(cycleStart);
    assert.equal(onlineCycle.filter(entry=>entry.who==="owner-restart"&&["/patch","/update"].some(path=>entry.path.endsWith(path))).length,0,"Offline-online transition retried blocked conflict");
    assert.deepEqual(await readJournal(second),[conflictRow]);
    assert.deepEqual(await readEditorEntity(),remote);
    await assertStableConflict(second,conflictRow);

    stage="save acceptance result";
    const result={noteId,baselineVersion:baseline.version,remoteVersion:remote.version,baselineWriterId:baseline.updatedBy,remoteWriterId:remote.updatedBy,journalState:conflictRow.state,requestId:conflictRow.requestId,serverConflict:{status:rejected.status,path:rejected.path,payload:rejected.payload},secondRestartPreserved:true,noConflictRetriesAfterRestart:true,noForcedRebaseAfterOfflineOnline:true,ownerDraftVisible:true,remoteCanonicalUnchanged:true,clipboard:clipboardResult};
    await save("offline-note-conflict-result",result);
    console.log("JAZZ_OFFLINE_NOTE_CONFLICT_PASS",JSON.stringify(result));
    return result;
  }catch(cause){error=cause;throw cause;}
  finally{
    await ownerClient?.close().catch(()=>{});await editorClient?.close().catch(()=>{});
    await owner.page.context().setOffline(false).catch(()=>{});
    await save("offline-note-conflict-trace",{stage,boardId:board,noteId:fixture,baseline,remote,originalRow,conflictRow,requests:traces.map(({who,stage,path,payload,status,at})=>({who,stage,path,payload,status,at})),clipboard:clipboardResult,error:error?.message??null});
  }
}
