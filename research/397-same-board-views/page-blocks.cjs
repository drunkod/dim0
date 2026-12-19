// Research fixture only; no network, application router, or installed browser.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const child=require("node:child_process");
const {createHash}=require("node:crypto");
const {createRequire}=require("node:module");
const {pathToFileURL}=require("node:url");
const repo=path.resolve(process.env.DIM_REPO||".");
const sha="8105f4fe0f640b93dfc1215a1a386b18d133e877";
const web=path.join(repo,"webui"), srv=path.join(repo,"integrations/patchboard/apps/server");
const wr=createRequire(web+"/package.json"), sr=createRequire(srv+"/package.json");
const read=p=>fs.readFileSync(path.join(repo,p));
const verify=(p,id)=>{
  const bytes=read(p), blob=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
  assert.equal(blob,id,p);return bytes.toString("utf8");
};
const toolbar=verify("webui/src/features/board/harness/chrome/toolbar.tsx","2a93ad54930d7e09bdff3e6e9c9cf3f5c665a69b");
const apiSource=verify("webui/src/features/board/jazz/jazz-canvas-api.ts","f15004720c9faeef999280f87284b60f9a08e25e");
verify("integrations/patchboard/apps/server/src/canvas-versioned-patch.ts","cb5dfbe1314b6fbfa30b3736128d8173c31296ac");
verify("integrations/patchboard/apps/server/src/canvas-entity-service.ts","67627d1d821d80967c169d4bad3a1fcdc7f7e89a");
const sourceChanges=child.execFileSync("git",["diff","--name-only",sha,"--","integrations/patchboard/apps/server/src","integrations/patchboard/packages"],{cwd:repo,encoding:"utf8"}).trim().split("\n").filter(Boolean);
const knownInactive=new Set(["apps/server/src/canvas-reparent.ts","apps/server/src/private-board-routes.ts","packages/jazz-schema/canvas-offline-reparent.ts","packages/jazz-schema/package.json"].map(p=>"integrations/patchboard/"+p));
assert(sourceChanges.every(p=>knownInactive.has(p)),sourceChanges.join("\n"));
const original=[...toolbar.matchAll(/id: "(board|files|list)" as const, label: "([^"]+)"/g)].map(([,id,label])=>[id,label]);
assert.deepEqual(original,[["board","Board"],["files","Files"],["list","List"]]);
const dom=new (wr("jsdom").JSDOM)("<main></main>",{url:"http://localhost/"});
for(const k of ["window","document","HTMLElement","MutationObserver","Event","localStorage"])global[k]=dom.window[k];
const React=wr("react"), h=React.createElement;
const {render,waitFor,fireEvent,within,cleanup}=wr("@testing-library/react");
const {useState,useEffect,useRef}=React;
const mod={exports:{}};
new Function("module","exports","require",wr("esbuild").transformSync(apiSource,{loader:"ts",format:"cjs"}).code)(mod,mod.exports,wr);
const {loadJazzCanvas,patchJazzCanvasMarkdown}=mod.exports;
const boardId="10000000-0000-4000-8000-000000000001";
const ids={A:"20000000-0000-4000-8000-000000000001",B:"20000000-0000-4000-8000-000000000002"};
const accounts={owner:"30000000-0000-4000-8000-000000000001",editor:"30000000-0000-4000-8000-000000000002",viewer:"30000000-0000-4000-8000-000000000003"};
const blocks=Object.freeze([
  Object.freeze({id:"A-summary",entityId:ids.A,kind:"summary"}),
  Object.freeze({id:"B",entityId:ids.B,kind:"summary"}),
  Object.freeze({id:"A-detail",entityId:ids.A,kind:"detail"}),
]);
const blockById=new Map(blocks.map(x=>[x.id,x]));
const baseOrder=blocks.map(b=>b.id), localOrder=["A-detail","A-summary","B"];
const preferenceKey=a=>"pilot397:view:"+JSON.stringify([a,boardId]);
const writes=[], reads=[], refresh=new Set();
let receipt;
/** Render a view of one snapshot; keep the board editor mounted across view switches. */
function Shell({actor,enabled}) {
  const values=JSON.parse(localStorage.getItem(preferenceKey(actor))||"null");
  const [mode,setMode]=useState(enabled?values?.mode||"board":"board");
  const [order,setOrder]=useState(enabled?values?.order||baseOrder:baseOrder);
  const [snapshot,snapshotSet]=useState(null);
  const [dirty,setDirty]=useState(null);
  const [committing,setCommitting]=useState(false), [error,setError]=useState(null);
  const requestInFlight=useRef(false);
  useEffect(()=>{
    let active=true;
    async function read(){const next=await loadJazzCanvas(boardId,actor);if(active)snapshotSet(next);}
    refresh.add(read);read().catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false;refresh.delete(read);};
  },[actor]);
  if(error)return h("p",{role:"alert"},error);
  if(!snapshot)return h("p",null,"loading");
  const isEditor=snapshot.role==="owner"||snapshot.role==="member";
  const map=new Map(snapshot.entities.map(x=>[x.id,x]));
  const a=map.get(ids.A), b=map.get(ids.B);
  function choose(next) {
    setMode(next);
    if(enabled)localStorage.setItem(preferenceKey(actor),JSON.stringify({mode:next,order}));
  }
  function reorder() {
    setOrder(localOrder);
    localStorage.setItem(preferenceKey(actor),JSON.stringify({mode,order:localOrder}));
  }
  async function approvedOwnerTitleEdit(){
    if(snapshot.role!=="owner"||requestInFlight.current)return;
    requestInFlight.current=true;setCommitting(true);
    try{
      receipt=await patchJazzCanvasMarkdown(boardId,a.id,a.version,"issue397-one-owner-title",
        {label_markdown:"A after CAS"},actor);
      await Promise.all([...refresh].map(read=>read()));
    } catch(e){setError(e.message);}
    finally{requestInFlight.current=false;setCommitting(false);}
  }
  const opts=enabled?[...original,["page","Page"],["blocks","Blocks"]]:original;
  const title=x=>x.payload.label.markdown;
  const itemProps=x=>({"data-entity":x.id,"data-version":x.version});
  return h("section",{"aria-label":"account "+actor,"data-board":snapshot.board_id,"data-role":snapshot.role},
    h("nav",{"aria-label":"Change view"},opts.map(([id,label])=>h("button",{key:id,"aria-pressed":mode===id,onClick:()=>choose(id)},label))),
    h("div",{"data-part":"canvas",hidden:mode!=="board"},
      h("span",{...itemProps(a)},title(a)),h("span",{...itemProps(b)},title(b)),
      isEditor&&h("label",null,"Fixture unsaved body",h("textarea",{value:dirty??a.payload.content.markdown,onChange:e=>setDirty(e.target.value)})),
      snapshot.role==="owner"&&h("button",{disabled:committing,onClick:approvedOwnerTitleEdit},"Commit A title"),),
    (mode==="page"||mode==="blocks")&&h("div",{"data-part":mode},
      order.map(k=>{const block=blockById.get(k), entity=map.get(block.entityId);
        return h("article",{key:block.id,"data-block":block.id,...itemProps(entity)},
          h("h3",null,title(entity)),mode==="page"&&block.kind==="detail"&&h("p",null,entity.payload.content.markdown));
      }),
      mode==="blocks"&&isEditor&&h("button",{onClick:reorder},"Move A-detail first")));
}
async function run(){
  process.env.JAZZ_APP_DIR=path.join(repo,"integrations/patchboard/packages/jazz-schema");
  const lazy=p=>import(pathToFileURL(p).href);
  const {createJazz,sqlite}=await lazy(sr.resolve("jazz-tools/backend"));
  const {app}=await lazy(sr.resolve("@patchboard/jazz-schema"));
  const permissions=JSON.parse(fs.readFileSync(sr.resolve("@patchboard/jazz-schema/private.permissions.json")));
  const {listCanvasEntities,canvasBoardRole}=await lazy(srv+"/src/canvas-entity-service.ts");
  const {patchCanvasMarkdown}=await lazy(srv+"/src/canvas-versioned-patch.ts");
  const temp=fs.mkdtempSync("/tmp/dim0-397-page-db-");
  const server=await createJazz({app,permissions,store:sqlite({path:temp}),authenticate:()=>null}).ready();
  try{
    const db=server.db, global={tier:"global"};
    const owner=accounts.owner;
    await db.insert(app.boards,{title:"Issue397 projection fixture",ownerId:owner},{id:boardId}).wait(global);
    await db.insert(app.boardMembers,{boardId,userId:accounts.editor,role:"editor"}).wait(global);
    await db.insert(app.boardMembers,{boardId,userId:accounts.viewer,role:"viewer"}).wait(global);
    for(const [letter,id] of Object.entries(ids)){
      const n=letter==="A"?1:2;
      const payload={id,graphUid:boardId,type:"note",version:7,label:{markdown:letter+" original"},content:{markdown:letter+" canonical body"},
        properties:{nodePosition:{type:"position",position:{x:n*12.5,y:n*40}},listOrder:{type:"number",number:n*100}}};
      await db.insert(app.canvasEntities,{boardId,kind:"node",payload,version:7,updatedBy:owner},{id}).wait(global);
    }
    const rows=async()=>Object.fromEntries((await listCanvasEntities(db,boardId,owner)).map(v=>[v.id,v]));
    const memberships=()=>db.all(app.boardMembers.where({boardId}));
    const originalRows=await rows(), acl=await memberships();
    const events=()=>db.all(app.canvasPatchEvents.where({boardId}));
    const receipts=()=>db.all(app.canvasPatchReceipts.where({boardId}));
    // Stub the HTTP boundary only. Fixture actors are pre-set; no session or external network.
    globalThis.fetch=async(relative,init)=>{
      const actor=init.headers["X-Expected-Account-Id"];assert(Object.values(accounts).includes(actor));
      assert.equal(init.credentials,"include");
      const url=new URL(relative,"http://localhost");
      if(init.method==="GET"){
        assert.equal(url.pathname,"/patchboard-private/api/canvas");
        assert.equal(url.searchParams.get("board_id"),boardId);
        reads.push(actor);
        return Response.json({board_id:boardId,role:await canvasBoardRole(db,boardId,actor),entities:await listCanvasEntities(db,boardId,actor)});
      }
      assert.equal(init.method,"POST");
      assert.equal(url.pathname,"/patchboard-private/api/canvas/patch");
      assert.equal(actor,owner);
      const body=JSON.parse(init.body);
      assert.deepEqual(body,{board_id:boardId,entity_id:ids.A,expected_version:7,request_id:"issue397-one-owner-title",field_patch:{label_markdown:"A after CAS"}});
      writes.push(body);
      return Response.json(await patchCanvasMarkdown(db,{boardId,actorId:actor,id:body.entity_id,expectedVersion:body.expected_version,requestId:body.request_id,patch:body.field_patch}));
    };
    const displayed=async(component)=>{const r=render(component);await waitFor(()=>assert.ok(r.container.querySelector("section")));return r;};
    const scope=(r)=>within(r.container.querySelector("section"));
    const button=(r,n)=>scope(r).getByRole("button",{name:n});
    const click=(r,n)=>fireEvent.click(button(r,n));
    const label=(r)=>scope(r).getByRole("navigation",{name:"Change view"});
    const selected=(r,n)=>assert.equal(button(r,n).getAttribute("aria-pressed"),"true");
    const projected=(r,part)=>[...r.container.querySelectorAll('[data-part="'+part+'"] article')].map(e=>[e.dataset.block,e.dataset.entity,Number(e.dataset.version),e.querySelector("h3").textContent]);
    const expectBlock=(r,part,order,version=7,name="A original")=>{
      assert.deepEqual(projected(r,part),order.map(k=>{const id=blockById.get(k).entityId;return [k,id,id===ids.A?version:7,id===ids.A?name:"B original"];}));
      assert.equal(r.container.querySelector("section").dataset.board,boardId);
    };
    const off=await displayed(h(Shell,{actor:owner,enabled:false}));
    assert.deepEqual(within(label(off)).getAllByRole("button").map(x=>x.textContent),["Board","Files","List"]);
    assert.equal(off.container.querySelector('[data-part="canvas"]').hidden,false);off.unmount();
    const o=await displayed(h(Shell,{actor:owner,enabled:true}));
    const e=await displayed(h(Shell,{actor:accounts.editor,enabled:true}));
    const v=await displayed(h(Shell,{actor:accounts.viewer,enabled:true}));
    const input=scope(o).getByRole("textbox",{name:"Fixture unsaved body"});
    fireEvent.change(input,{target:{value:"A unsaved\nsecond line"}});
    click(o,"Page");expectBlock(o,"page",baseOrder);assert.equal(o.container.querySelector('[data-part="canvas"]').hidden,true);
    click(o,"Blocks");expectBlock(o,"blocks",baseOrder);click(o,"Move A-detail first");expectBlock(o,"blocks",localOrder);
    selected(e,"Board"); click(e,"Page");expectBlock(e,"page",baseOrder);
    click(v,"Blocks");expectBlock(v,"blocks",baseOrder);assert.equal(scope(v).queryByRole("button",{name:"Move A-detail first"}),null);
    click(o,"Page");expectBlock(o,"page",localOrder);
    click(o,"Board");selected(o,"Board");
    assert.equal(scope(o).getByRole("textbox",{name:"Fixture unsaved body"}),input);
    assert.equal(input.value,"A unsaved\nsecond line");
    assert.equal(writes.length,0); assert.deepEqual(await rows(),originalRows);
    assert.equal((await events()).length,0);assert.equal((await receipts()).length,0);
    // An ordinary explicit Owner CAS of A, separate from the unsaved body and projection.
    click(o,"Commit A title");
    await waitFor(()=>expectBlock(e,"page",baseOrder,8,"A after CAS"));
    await waitFor(()=>expectBlock(v,"blocks",baseOrder,8,"A after CAS"));
    click(o,"Page");expectBlock(o,"page",localOrder,8,"A after CAS");
    assert.equal(writes.length,1);assert.equal(receipt.previousVersion,7);assert.equal(receipt.version,8);assert.equal(receipt.replayed,false);
    const after=await rows(), gotA=after[ids.A], beforeA=originalRows[ids.A];
    assert.deepEqual(Object.keys(after).sort(),[ids.A,ids.B]);
    assert.deepEqual(after[ids.B],originalRows[ids.B]);
    assert.deepEqual(gotA.payload.properties,beforeA.payload.properties);
    assert.deepEqual(gotA.payload.content,beforeA.payload.content);
    assert.equal(gotA.id,ids.A);assert.equal(gotA.boardId,boardId);assert.equal(gotA.version,8);
    assert.deepEqual(await memberships(),acl);
    assert.equal((await events()).length,1);assert.equal((await receipts()).length,1);
    // Reload preferences per actor; OFF ignores stored optics and preserves old menu.
    o.unmount();e.unmount();v.unmount();
    const reopen=await displayed(h(Shell,{actor:owner,enabled:true}));selected(reopen,"Page");expectBlock(reopen,"page",localOrder,8,"A after CAS");reopen.unmount();
    const peer=await displayed(h(Shell,{actor:accounts.editor,enabled:true}));selected(peer,"Page");expectBlock(peer,"page",baseOrder,8,"A after CAS");peer.unmount();
    const offAgain=await displayed(h(Shell,{actor:owner,enabled:false}));selected(offAgain,"Board");
    assert.deepEqual(within(label(offAgain)).getAllByRole("button").map(x=>x.textContent),["Board","Files","List"]);offAgain.unmount();
    assert.equal(writes.length,1);
    console.log(JSON.stringify({pass:true,main:sha,checks:["OFF Board/Files/List before and after stored Page","same-board Canvas → Page → Blocks → Canvas","same mounted dirty editor DOM and two-line draft","A-detail only moved; independent actor mode/order and reopen","real Jazz ordinary Owner CAS staged, one write/receipt/event","A v7→v8 both block identities; B, geometry/listOrder, body, ACL intact"],transport:"in-process Fetch fixture, actual client and Jazz service/SQLite",reads:reads.length,writes:writes.length,board:boardId,ids,sourceChanges}));
  }finally{cleanup();dom.window.close();await server.close();fs.rmSync(temp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

