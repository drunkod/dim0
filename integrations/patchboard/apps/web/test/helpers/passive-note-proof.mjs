import assert from "node:assert/strict";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// Three independently authenticated browser contexts, one genuine editor.
// Requests are recorded without credentials, invitation links or headers.
export async function runPassiveNoteProof({owner,editor,viewer,board,origin,api,save,evidence,diagnostics,browser}) {
  const people={owner,editor,viewer};
  const op=owner.page,ep=editor.page,vp=viewer.page;
  const url=origin+"/boards/"+board;
  const options={timeout:30000};
  const title="Editor closeout note",body="Edited by Helium Editor - closeout body";
  const trace=[],callbacks=[],requests=new Map(),receipts=[],receiptReads=[],observations=[];
  let editorBeforeEscape,renamed,gesture={};
  let stage="invite",noteId,baseline,result="FAIL";
  assert.equal(new Set(Object.values(people).map(p=>p.identity.accountId)).size,3);
  for(const [who,{page}] of Object.entries(people)){
    page.on("request",r=>{
      const path=new URL(r.url()).pathname;
      if(r.method()!=="POST"||!/^\/patchboard-private\/api\/canvas\/(create|update|delete|patch)$/.test(path))return;
      const data=r.postDataJSON();
      const entry={who,stage,path,at:new Date().toISOString(),id:data.entity_id??data.payload?.id,expectedVersion:data.expected_version};
      if(who==="editor"&&stage==="editor renames and edits note"&&entry.id===noteId){
        entry.bodyMarkdown=data.field_patch?.content_markdown??data.payload?.content?.markdown;
        entry.requestId=data.request_id;
      }
      requests.set(r,entry);trace.push(entry);
    });
    page.on("response",r=>{
      const entry=requests.get(r.request());if(!entry)return;
      entry.status=r.status();
      if(entry.who!=="editor"||entry.stage!=="editor renames and edits note"||entry.id!==noteId)return;
      receiptReads.push(r.json().then(data=>{
        receipts.push({path:entry.path,requestId:entry.requestId,status:r.status(),id:data.id,version:data.version,previousVersion:data.previousVersion,receiptId:data.receiptId,replayed:data.replayed,writer:data.updatedBy,markdown:data.payload?.content?.markdown});
      }).catch(error=>{receipts.push({path:entry.path,status:r.status(),error:String(error)});}));
    });
    // Optional source-level diagnostics during the red reproduction.
    page.on("console",msg=>{
      if(msg.text().startsWith("SHEET_UPDATE_TRACE "))callbacks.push({who,stage,at:new Date().toISOString(),...JSON.parse(msg.text().slice(19))});
    });
  }
  const canvas=async page=>{
    const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);return r.body;
  };
  const read=async page=>(await canvas(page)).entities.find(e=>e.id===noteId);
  const open=async page=>{await navigateStyled(page,url);await page.bringToFront();};
  const snap=(page,name)=>page.screenshot({path:join(evidence,name+".png")});
  const visible=async page=>{
    await expect(page.getByRole("button",{name:title,exact:true})).toBeVisible(options);
    await expect(page.locator(".ProseMirror").getByText(body,{exact:true})).toBeVisible(options);
  };
  async function invite(person,role){
    await open(op);
    await op.getByRole("button",{name:"Share this board"}).click();
    const dlg=op.getByRole("dialog");
    await dlg.getByRole("radio",{name:role==="editor"?"Edit":"View",exact:true}).click();
    await dlg.getByRole("button",{name:"Create link",exact:true}).click();
    const link=await dlg.getByLabel("Invitation link").inputValue();
    assert.equal(new URL(link).origin,origin);
    await dlg.getByRole("button",{name:"Close",exact:true}).click();
    assert.equal((await api(person.page,"canvas?board_id="+board)).status,403);
    await person.page.goto(link);
    const review=person.page.getByRole("button",{name:"Review invitation",exact:true});
    if(await review.isVisible())await review.click();
    await person.page.getByRole("button",{name:"Accept invitation",exact:true}).click();
    await expect(person.page).toHaveURL(url,options);
    assert.equal((await canvas(person.page)).role,role==="editor"?"member":"viewer");
  }
  // Observe the actual native wrapper, not the two paint-only canvases.
  // These listeners only read synthetic test input; they never alter dispatch.
  const beginGestureTrace=()=>op.evaluate(()=>{
    const host=document.querySelector("[data-canvas-host]");
    const rect=el=>{const r=el?.getBoundingClientRect();return r?{x:r.x,y:r.y,width:r.width,height:r.height}:null;};
    const desc=el=>el instanceof Element?{tag:el.tagName,role:el.getAttribute("role"),slot:el.getAttribute("data-slot"),label:el.getAttribute("aria-label"),canvasHost:el===host,inHost:!!host?.contains(el),pointerEvents:getComputedStyle(el).pointerEvents}:null;
    const selected=()=>Array.from(document.querySelectorAll('button[aria-pressed="true"]')).map(el=>el.getAttribute("aria-label")).filter(Boolean);
    const snapshot=()=>({viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},focus:document.hasFocus(),visibility:document.visibilityState,host:rect(host),hostCursor:host&&getComputedStyle(host).cursor,readyCoachmark:!!document.querySelector(".coachmark-layer"),offlineControl:!!document.querySelector('button[aria-label="Download for offline use"],button[aria-label="Refresh offline copy"]'),selected:selected(),points:[{x:580,y:310},{x:920,y:540}].map(p=>({...p,hit:desc(document.elementFromPoint(p.x,p.y)),stack:document.elementsFromPoint(p.x,p.y).slice(0,6).map(desc)}))});
    const events=[];
    const record=phase=>e=>{if(events.length>=160)return;events.push({phase,type:e.type,ms:performance.now(),x:e.clientX,y:e.clientY,button:e.button,buttons:e.buttons,pointerId:e.pointerId,isTrusted:e.isTrusted,target:desc(e.target),pathHasHost:e.composedPath().includes(host),hostCapture:!!host?.hasPointerCapture(e.pointerId),hit:desc(document.elementFromPoint(e.clientX,e.clientY)),selected:selected(),defaultPrevented:e.defaultPrevented});};
    const types=["pointerdown","pointermove","pointerup","pointercancel","gotpointercapture","lostpointercapture"];
    const capture=record("document-capture"),bubble=record("host-bubble");
    for(const type of types){document.addEventListener(type,capture,{capture:true,passive:true});host?.addEventListener(type,bubble,{passive:true});}
    window.__wave36NoteGesture={events,snapshot,dispose:()=>{for(const type of types){document.removeEventListener(type,capture,true);host?.removeEventListener(type,bubble);}}};
    return snapshot();
  });
  const captureGesture=()=>op.evaluate(()=>{const t=window.__wave36NoteGesture;return t?{state:t.snapshot(),events:t.events.slice()}:null;});
  const settle=async()=>{
    let last="",since=0;
    await expect.poll(async()=>{
      const next=JSON.stringify(await read(op));
      if(next!==last){last=next;since=Date.now();}
      return Date.now()-since>=3300;
    },{timeout:20000,intervals:[300,500]}).toBe(true);
    return read(op);
  };
  try{
    await invite(editor,"editor");await invite(viewer,"viewer");
    stage="blocked pre-hydration Owner gesture";
    let release,heldReads=0,releasedReads=0;
    const routeErrors=[],pending=new Set();
    const gate=new Promise(resolve=>{release=resolve;});
    const match=url=>url.pathname==="/patchboard-private/api/canvas"&&url.searchParams.get("board_id")===board;
    const hold=route=>{
      heldReads++;
      const task=(async()=>{await gate;try{await route.continue();releasedReads++;}catch(error){routeErrors.push(String(error));}})();
      pending.add(task);void task.then(()=>pending.delete(task));return task;
    };
    await op.route(match,hold);
    let controlled;
    try{
      await open(op);
      await expect.poll(()=>heldReads,options).toBeGreaterThan(0);
      gesture.beforeTool=await beginGestureTrace();
      assert.equal(gesture.beforeTool.readyCoachmark,false);
      assert.equal(gesture.beforeTool.offlineControl,false);
      const tool=op.getByRole("button",{name:"Note",exact:true});
      await expect(tool).toBeVisible(options);
      await expect(tool).toBeDisabled(options);
      const button=await tool.boundingBox();assert.ok(button);
      await op.mouse.click(button.x+button.width/2,button.y+button.height/2);
      await expect(tool).toHaveAttribute("aria-pressed","false",options);
      await op.keyboard.press("n");
      await expect(op.getByRole("button",{name:"Select",exact:true})).toHaveAttribute("aria-pressed","true",options);
      await expect(tool).toHaveAttribute("aria-pressed","false",options);
      gesture.earlyBeforeDrag=await captureGesture();
      await op.mouse.move(580,310);await op.mouse.down();await op.mouse.move(920,540,{steps:14});await op.mouse.up();
      await op.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      gesture.earlyAfterDrag=await captureGesture();
      const earlyNote=op.getByRole("button",{name:"Untitled",exact:true});
      await expect(earlyNote).toHaveCount(0,options);
      controlled={heldReads,enabled:await tool.isEnabled(),localBeforeRelease:await earlyNote.isVisible(),requestsBeforeRelease:trace.filter(r=>r.path.endsWith("/create"))};
      assert.equal(controlled.enabled,false);
      assert.equal(controlled.localBeforeRelease,false);
      assert.deepEqual(controlled.requestsBeforeRelease,[]);
    }finally{release();await Promise.all([...pending]);}
    try{
      await expect(op.getByRole("button",{name:"Download for offline use",exact:true})).toBeVisible(options);
      await expect.poll(()=>releasedReads,options).toBeGreaterThan(0);
      controlled.releasedReads=releasedReads;controlled.routeErrors=routeErrors;
      assert.deepEqual(routeErrors,[]);
      await expect(op.getByRole("button",{name:"Note",exact:true})).toBeEnabled(options);
      await expect(op.getByRole("button",{name:"Note",exact:true})).toHaveAttribute("aria-pressed","false",options);
      await expect(op.getByRole("button",{name:"Select",exact:true})).toHaveAttribute("aria-pressed","true",options);
    }finally{await Promise.all([...pending]);await op.unroute(match,hold);}
    controlled.canonicalAfter=(await canvas(op)).entities.length;
    controlled.localAfter=await op.getByRole("button",{name:"Untitled",exact:true}).isVisible();
    controlled.creates=trace.filter(r=>r.path.endsWith("/create"));
    assert.equal(controlled.canonicalAfter,0);
    assert.equal(controlled.localAfter,false);
    assert.deepEqual(controlled.creates,[]);
    await save("diagnostics/pre-hydration-owner-gesture",{controlled,gesture});
    console.log("PRE_HYDRATION_OWNER_GESTURE_BLOCKED_PASS",JSON.stringify(controlled));
    stage="owner creates empty note";
    // Continue on the same now-hydrated page. No retry or route reload.
    await op.evaluate(()=>window.__wave36NoteGesture?.dispose());
    gesture.beforeTool=await beginGestureTrace();
    await op.getByRole("button",{name:"Note",exact:true}).click();
    gesture.beforeDrag=await captureGesture();
    const created=op.waitForResponse(r=>r.url().endsWith("/canvas/create")&&r.request().method()==="POST");
    void created.catch(()=>{});
    // Keep the original fixed coordinates and real pointer gesture for this reproduction.
    await op.mouse.move(580,310);await op.mouse.down();await op.mouse.move(920,540,{steps:14});await op.mouse.up();
    gesture.afterDrag=await captureGesture();
    const response=await created;assert.equal(response.status(),201);
    const note=await response.json();noteId=note.id;
    assert.ok(noteId);
    await expect.poll(async()=>(await read(op))?.id,options).toBe(noteId);
    assert.equal(trace.filter(r=>r.who==="owner"&&r.path.endsWith("/create")&&r.stage==="owner creates empty note").length,1,"one real Owner create request");
    assert.equal(trace.find(r=>r.who==="owner"&&r.path.endsWith("/create")&&r.stage==="owner creates empty note")?.status,201);
    stage="passive clients remain open";
    await open(vp);await open(ep);
    await expect(vp.getByRole("button",{name:"Note",exact:true})).toBeDisabled(options);
    await expect(ep.getByRole("button",{name:"Note",exact:true})).toBeEnabled(options);
    for(const {page} of Object.values(people))await expect(page.getByRole("button",{name:"Untitled",exact:true})).toBeVisible(options);
    // Independent authorized Viewer must read the one newly created record
    // before the Editor changes it. Read-only polling cannot create a note.
    const initialOwner=await read(op);
    assert.ok(initialOwner);assert.equal(initialOwner.id,noteId);assert.equal(initialOwner.version,note.version);
    await expect.poll(async()=>await read(vp),options).toEqual(initialOwner);
    const initialViewer=await read(vp);
    assert.deepEqual(initialViewer,initialOwner);
    assert.deepEqual((await canvas(vp)).entities.map(e=>e.id),[noteId]);
    await save("passive-note-independent-create",{id:noteId,ownerVersion:initialOwner.version,viewerVersion:initialViewer.version,exactRecord:true,viewerRole:(await canvas(vp)).role});
    stage="editor renames and edits note";
    await ep.bringToFront();
    await ep.getByRole("button",{name:"Untitled",exact:true}).click();
    const titleInput=ep.getByPlaceholder("Untitled",{exact:true});
    await titleInput.fill(title);await titleInput.press("Enter");
    await expect.poll(async()=>(await read(ep))?.payload.label?.markdown,options).toBe(title);
    renamed=await read(ep);
    await ep.getByTitle("Double-click to edit",{exact:true}).dblclick();
    const editable=ep.locator(".ProseMirror[contenteditable=true]");
    await editable.fill(body);
    editorBeforeEscape=await editable.evaluate(el=>({text:el.textContent,document:el.editor?.getJSON()??null,markdown:el.editor?.storage?.markdown?.getMarkdown()??null}));
    await editable.press("Escape");
    await expect(editable).toHaveCount(0,options);
    // A stable pre-edit record is not a successful commit. Require the exact
    // expected canonical body before starting the existing stability window.
    await expect.poll(async()=>{
      const current=await read(op);
      const next={version:current?.version,writer:current?.updatedBy,markdown:current?.payload.content?.markdown};
      if(JSON.stringify(observations.at(-1))!==JSON.stringify(next))observations.push(next);
      return next.markdown;
    },{...options,message:"Owner must independently read the Editor body before stability check"}).toBe(body);
    const settled=await settle();
    baseline=settled;
    assert.deepEqual(trace.filter(r=>r.stage!=="owner creates empty note"&&r.who!=="editor"),[],"Passive clients emitted canvas mutations");
    assert.equal(settled.payload.content.markdown,body);
    assert.equal(settled.payload.label.markdown,title);
    assert.equal(settled.updatedBy,editor.identity.accountId);
    assert.ok(settled.version>note.version);
    assert.ok(settled.version>renamed.version,"body edit advances the version after rename");
    await Promise.all(receiptReads);
    const patches=trace.filter(r=>r.who==="editor"&&r.path.endsWith("/patch")&&r.id===noteId&&r.bodyMarkdown===body);
    assert.ok(patches.some(p=>p.status===200),"expected body patch must commit successfully");
    assert.ok(receipts.some(r=>r.status===200&&r.markdown===body&&r.writer===editor.identity.accountId&&r.receiptId&&r.version>renamed.version),"expected Editor receipt must attest the committed body");
    stage="passive clients see remote edit and reload";
    for(const person of Object.values(people)){
      await visible(person.page);
      await open(person.page);
      await visible(person.page);
      assert.deepEqual(await read(person.page),baseline);
    }
    await settle();
    assert.deepEqual(await read(op),baseline);
    assert.deepEqual(trace.filter(r=>r.stage!=="owner creates empty note"&&r.who!=="editor"),[]);
    assert.deepEqual(trace.filter(r=>r.stage==="passive clients see remote edit and reload"),[]);
    await snap(op,"owner-note");await snap(vp,"viewer-note");
    stage="deliberate stale control";
    const attempt={board_id:board,entity_id:noteId,expected_version:baseline.version,payload:{...baseline.payload,label:{markdown:"Forbidden synthetic edit"}}};
    assert.equal((await api(ep,"canvas/update",{...attempt,expected_version:note.version})).status,409);
    assert.deepEqual(await read(op),baseline);
    stage="downgrade editor";
    await diagnostics.step(op,"Owner downgrade Editor: bring board to front",null,()=>op.bringToFront());
    const share=op.getByRole("button",{name:"Share this board"});
    await diagnostics.step(op,"Owner downgrade Editor: click Share this board",share,()=>share.click());
    const select=op.getByRole("dialog").getByRole("listitem").filter({hasText:editor.identity.accountId.slice(0,8)}).getByRole("combobox");
    await diagnostics.step(op,"Owner downgrade Editor: confirm role selector is member",select,()=>expect(select).toHaveValue("member",options));
    const confirmDowngrade=diagnostics.acceptNextDialog(op,"Owner downgrade Editor: accept confirmation dialog");
    const changed=op.waitForResponse(r=>r.url().endsWith("/members/role")&&r.request().method()==="POST");
    // Observe the response promise immediately, even if the control itself times out.
    void changed.catch(()=>{});
    await diagnostics.step(op,"Owner downgrade Editor: select Viewer",select,()=>select.selectOption("viewer"));
    await confirmDowngrade();
    await diagnostics.step(op,"Owner downgrade Editor: verify role response",null,async()=>assert.equal((await changed).status(),200));
    await diagnostics.step(ep,"Downgraded Editor: verify Viewer role",null,()=>expect.poll(async()=>(await canvas(ep)).role,options).toBe("viewer"));
    const close=op.getByRole("dialog").getByRole("button",{name:"Close",exact:true});
    await diagnostics.step(op,"Owner downgrade Editor: click Close",close,()=>close.click());
    await diagnostics.step(ep,"Downgraded Editor: reopen board",null,()=>open(ep));
    const noteTitle=ep.getByRole("button",{name:title,exact:true});
    await diagnostics.step(ep,"Downgraded Editor: verify note is visible",noteTitle,()=>visible(ep));
    await diagnostics.step(ep,"Downgraded Editor: verify read-only status",ep.getByRole("status",{name:"Board is read-only"}),()=>expect(ep.getByRole("status",{name:"Board is read-only"})).toBeVisible(options));
    await diagnostics.step(ep,"Downgraded Editor: click note title",noteTitle,()=>noteTitle.click());
    await diagnostics.step(ep,"Downgraded Editor: verify no title input",ep.getByPlaceholder("Untitled",{exact:true}),()=>expect(ep.getByPlaceholder("Untitled",{exact:true})).toHaveCount(0));
    const noteBody=ep.locator(".ProseMirror");
    await diagnostics.step(ep,"Downgraded Editor: double-click note body",noteBody,()=>noteBody.dblclick({force:true}));
    await diagnostics.step(ep,"Downgraded Editor: verify body stays read-only",noteBody,()=>expect(ep.locator(".ProseMirror[contenteditable=true]")).toHaveCount(0));
    const downgradedNote=ep.getByRole("button",{name:"Note",exact:true});
    await expect(downgradedNote).toBeDisabled(options);
    await ep.keyboard.press("Escape");
    await ep.keyboard.press("n");
    await expect(downgradedNote).toHaveAttribute("aria-pressed","false",options);
    await expect(ep.getByRole("button",{name:"Select",exact:true})).toHaveAttribute("aria-pressed","true",options);
    await ep.mouse.move(300,650);await ep.mouse.down();await ep.mouse.move(500,800,{steps:14});await ep.mouse.up();
    await expect(ep.getByRole("button",{name:"Untitled",exact:true})).toHaveCount(0,options);
    assert.deepEqual((await canvas(ep)).entities.map(e=>e.id),[noteId]);
    stage="deliberate denied control";
    assert.equal((await api(ep,"canvas/update",attempt)).status,403);
    await settle();
    for(const {page} of Object.values(people))assert.deepEqual(await read(page),baseline);
    assert.deepEqual(trace.filter(r=>r.stage!=="owner creates empty note"&&r.who!=="editor"),[]);
    assert.deepEqual(trace.filter(r=>r.stage==="downgrade editor"),[]);
    await snap(ep,"downgraded-editor");
    assert.equal(trace.filter(r=>r.path.endsWith("/create")).length,1,"exactly one canvas create across all three clients");
    result="PASS";
    console.log("PASSIVE_NOTE_PROOF_PASS",JSON.stringify({noteId,version:baseline.version,writer:baseline.updatedBy,stale:409,denied:403}));
  }finally{
    gesture.final=await captureGesture().catch(error=>({error:String(error)}));
    await op.evaluate(()=>window.__wave36NoteGesture?.dispose()).catch(()=>{});
    await save("diagnostics/passive-note-gesture",{result,stage,gesture,creates:trace.filter(r=>r.path.endsWith("/create"))});
    console.log("PASSIVE_NOTE_GESTURE",JSON.stringify({result,stage,beforeTool:gesture.beforeTool,beforeDrag:gesture.beforeDrag?.state,afterDrag:gesture.afterDrag?.state,events:gesture.afterDrag?.events??gesture.final?.events,creates:trace.filter(r=>r.path.endsWith("/create"))}));
    await Promise.all(receiptReads);
    await save("diagnostics/passive-note-write-evidence",{result,stage,noteId,renamed,editorBeforeEscape,observations,receipts,trace});
    console.log("PASSIVE_NOTE_WRITE_EVIDENCE",JSON.stringify({result,stage,editorBeforeEscape,observations,receipts}));
    await save("passive-note-trace",{result,stage,browser,method:"automated visible browser controls; virtual passkeys",actors:Object.fromEntries(Object.entries(people).map(([who,p])=>[who,p.identity.accountId])),noteId,baseline,trace,callbacks});
    console.log("PASSIVE_NOTE_TRACE",JSON.stringify({result,stage,trace,callbacks}));
  }
}
