import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { fulfillContextSummary } from "./context-summary-fixture.mjs";
import { navigateStyled } from "./styled-navigation.mjs";
import { safeException } from "./browser-diagnostics.mjs";

/** Prove the currently shipped board-scoped discovery and navigation contracts across MCP and native chat. */
export async function scopedCanvasDiscoveryProof({owner,viewer,board,origin,api,authorize,connect,success,save}) {
  const page=owner.page,stage={name:"fixture"},clients=[],routeFailures=[];
  const ids={folderA:randomUUID(),folderB:randomUUID(),empty:randomUUID(),inner:randomUUID(),root:randomUUID(),noteA:randomUUID(),noteB:randomUUID(),nestedNote:randomUUID()};
  const marker="scope-marker-"+randomUUID();
  const titles={folderA:"Scope Folder A",folderB:"Scope Folder B",empty:"Scope Empty",inner:"Scope Inner Folder",root:"Scope Root Note",noteA:"Scope A Note",noteB:"Scope B Note",nestedNote:"Scope Nested Note"};
  const bodies={root:"Root body "+marker,noteA:"A body "+marker,noteB:"B body "+marker,nestedNote:"Nested body "+marker};
  const client=await connect(await authorize(owner,board,"board:read board:write","Scoped canvas discovery fixture"));clients.push(client);
  const call=async(name,args={},target=client)=>success(await target.callTool({name,arguments:{board_id:board,...args}}));
  let viewerClient;
  const viewerCall=(name,args={})=>call(name,args,viewerClient);
  const sorted=values=>[...values].sort((a,b)=>a.localeCompare(b));
  const noPayload=children=>{for(const child of children){const keys=Object.keys(child).sort();assert.deepEqual(keys,child.type==="folder"?["child_count","id","kind","title","type","version"]:["id","kind","title","type","version"]);for(const field of ["payload","body","content","markdown"])assert.ok(!(field in child),field);}return children;};
  const expectedChild=(id,kind,title,type,child_count)=>({id,kind,version:1,type,title,...(type==="folder"?{child_count}:{})});

  try {
    for(const [key,title,parent_id] of [["folderA",titles.folderA,null],["folderB",titles.folderB,null],["empty",titles.empty,null],["inner",titles.inner,ids.folderA]])
      await call("create_folder",{id:ids[key],title,x:0,y:0,parent_id});
    for(const key of ["root","noteA","noteB","nestedNote"])
      await call("write_note",{id:ids[key],title:titles[key],markdown:bodies[key],note_type:"rectangle",x:0,y:0,parent_id:key==="root"?null:key==="noteA"?ids.folderA:key==="noteB"?ids.folderB:ids.inner});

    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    const joined=await api(viewer.page,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});assert.equal(joined.status,200);
    viewerClient=await connect(await authorize(viewer,board,"board:read","Scoped canvas discovery viewer"));clients.push(viewerClient);
    const listed=(await viewerClient.listTools()).tools.find(tool=>tool.name==="list_canvas_entities");
    const schemas={list:listed.inputSchema,navigate:(await viewerClient.listTools()).tools.find(tool=>tool.name==="navigate").inputSchema,
      search:(await viewerClient.listTools()).tools.find(tool=>tool.name==="search_notes").inputSchema};
    for(const schema of [schemas.navigate,schemas.search])for(const field of ["parent_id","kind","node_type","projection","cursor"])assert.ok(!(field in schema.properties),field);
    for(const field of ["parent_id","kind","node_type","projection","cursor"])assert.ok(field in schemas.list.properties,field);
    assert.ok("offset" in schemas.list.properties);assert.ok("kind" in schemas.list.properties);

    const pages=[];let offset=0;
    do {const result=await viewerCall("list_canvas_entities",{limit:2,offset});pages.push(result);if(result.next_offset===null)break;assert.equal(result.next_offset,offset+2);offset=result.next_offset;}while(offset<=8);
    assert.deepEqual(pages.map(result=>result.next_offset),[2,4,6,null]);
    pages.push(await viewerCall("list_canvas_entities",{offset:8,limit:2}));
    assert.deepEqual(pages[4],{board_id:board,entities:[],next_offset:null});
    const pageIds=pages.flatMap(result=>result.entities.map(entity=>entity.id));
    assert.equal(pageIds.length,8);assert.equal(new Set(pageIds).size,8);assert.deepEqual(pageIds,sorted(Object.values(ids)));
    const all=await viewerCall("list_canvas_entities",{});
    assert.deepEqual(all.entities.map(entity=>entity.id),pageIds);
    assert.deepEqual(pages.map(p=>p.entities),[all.entities.slice(0,2),all.entities.slice(2,4),all.entities.slice(4,6),all.entities.slice(6,8),[]]);

    const collectScoped=async args=>{const out=[];let cursor=null;do{const page=await viewerCall("list_canvas_entities",{...args,limit:2,...(cursor===null?{}:{cursor})});out.push(page);assert.equal(page.projection,"metadata");assert.equal(page.next_offset,null);assert.equal(page.has_more,page.next_cursor!==null);assert.equal(page.truncated,false);cursor=page.next_cursor;}while(cursor!==null);return out;};
    const rootPages=await collectScoped({parent_id:null,projection:"metadata"});
    const nodePages=await collectScoped({kind:"node",node_type:"rectangle",projection:"metadata"});
    const folderPages=await collectScoped({parent_id:ids.folderA,projection:"metadata"});
    const emptyPages=await collectScoped({parent_id:ids.empty,projection:"metadata"});
    const innerPages=await collectScoped({parent_id:ids.inner,projection:"metadata"});
    assert.equal(rootPages.length,2);assert.equal(nodePages.length,2);assert.equal(folderPages.length,1);assert.equal(innerPages.length,1);
    const mismatch=await viewerClient.callTool({name:"list_canvas_entities",arguments:{board_id:board,parent_id:ids.folderA,projection:"metadata",cursor:rootPages[0].next_cursor}});assert.equal(mismatch.isError,true);
    const rootMeta=rootPages.flatMap(page=>page.entities),nodeMeta=nodePages.flatMap(page=>page.entities);
    const assertMetadata=entities=>{for(const entity of entities){assert.deepEqual(Object.keys(entity).sort(),["boardId","id","kind","node_type","parent_id","sheet_parent_id","title","updatedBy","version"].sort());for(const hidden of ["payload","body","source","content"])assert.ok(!(hidden in entity));}};
    assertMetadata(rootMeta);assertMetadata(nodeMeta);assertMetadata(folderPages.flatMap(page=>page.entities));assertMetadata(emptyPages.flatMap(page=>page.entities));assertMetadata(innerPages.flatMap(page=>page.entities));
    assert.deepEqual(rootMeta.map(entity=>entity.id),sorted([ids.folderA,ids.folderB,ids.empty,ids.root]));
    assert.deepEqual(nodeMeta.map(e=>e.id),sorted([ids.root,ids.noteA,ids.noteB,ids.nestedNote]));assert.deepEqual(folderPages.flatMap(page=>page.entities).map(e=>e.id),sorted([ids.noteA,ids.inner]));assert.deepEqual(innerPages.flatMap(page=>page.entities).map(e=>e.id),[ids.nestedNote]);assert.equal(emptyPages.flatMap(page=>page.entities).length,0);
    assert.ok(rootMeta.every(entity=>entity.parent_id===null));
    assert.equal(nodeMeta.find(e=>e.id===ids.noteA).parent_id,ids.folderA);assert.equal(nodeMeta.find(e=>e.id===ids.noteB).parent_id,ids.folderB);
    assert.equal(nodeMeta.find(e=>e.id===ids.nestedNote).parent_id,ids.inner);
    for(const entity of rootMeta)assert.equal(entity.title,titles[Object.keys(ids).find(key=>ids[key]===entity.id)]);
    const rootFull=await viewerCall("list_canvas_entities",{parent_id:null,projection:"full",limit:10});
    assert.deepEqual(rootFull.entities.map(entity=>entity.id),rootMeta.map(entity=>entity.id));

    const expectedRoot=[expectedChild(ids.folderA,"node",titles.folderA,"folder",2),expectedChild(ids.folderB,"node",titles.folderB,"folder",1),expectedChild(ids.empty,"node",titles.empty,"folder",0),expectedChild(ids.root,"node",titles.root,"rectangle")].sort((a,b)=>a.id.localeCompare(b.id));
    const expectedA=[expectedChild(ids.noteA,"node",titles.noteA,"rectangle"),expectedChild(ids.inner,"node",titles.inner,"folder",1)].sort((a,b)=>a.id.localeCompare(b.id));
    const expectedB=[expectedChild(ids.noteB,"node",titles.noteB,"rectangle")];
    const expectedInner=[expectedChild(ids.nestedNote,"node",titles.nestedNote,"rectangle")];
    const navRoot=await viewerCall("navigate",{target:"root"});
    const navA=await viewerCall("navigate",{target:ids.folderA});
    const navB=await viewerCall("navigate",{target:ids.folderB});
    const navEmpty=await viewerCall("navigate",{target:ids.empty});
    const navInner=await viewerCall("navigate",{target:ids.inner});
    assert.deepEqual(noPayload(navRoot.children),expectedRoot);assert.equal(navRoot.folder_id,null);assert.equal(navRoot.parent_id,null);assert.deepEqual(navRoot.breadcrumb,[]);
    assert.deepEqual(noPayload(navA.children),expectedA);assert.deepEqual(navA.breadcrumb,[{id:ids.folderA,title:titles.folderA}]);assert.equal(navA.parent_id,null);
    assert.deepEqual(noPayload(navB.children),expectedB);assert.deepEqual(navB.breadcrumb,[{id:ids.folderB,title:titles.folderB}]);assert.equal(navB.parent_id,null);
    assert.deepEqual(navEmpty.children,[]);assert.deepEqual(navEmpty.breadcrumb,[{id:ids.empty,title:titles.empty}]);
    assert.deepEqual(noPayload(navInner.children),expectedInner);assert.deepEqual(navInner.breadcrumb,[{id:ids.folderA,title:titles.folderA},{id:ids.inner,title:titles.inner}]);assert.equal(navInner.parent_id,ids.folderA);
    for(const [nav,count,parent,breadcrumb] of [[navRoot,4,null,[]],[navA,2,null,[{id:ids.folderA,title:titles.folderA}]],[navB,1,null,[{id:ids.folderB,title:titles.folderB}]],[navEmpty,0,null,[{id:ids.empty,title:titles.empty}]],[navInner,1,ids.folderA,[{id:ids.folderA,title:titles.folderA},{id:ids.inner,title:titles.inner}]]]){assert.equal(nav.child_count,count);assert.equal(nav.parent_id,parent);assert.deepEqual(nav.breadcrumb,breadcrumb);assert.equal(nav.children.length,count);}
    const upInner=await viewerCall("navigate",{target:"up",current_folder:ids.inner});assert.deepEqual(upInner,navA);
    const search=await viewerCall("search_notes",{query:marker});
    assert.deepEqual(search.matches.map(({id,parent_id})=>({id,parent_id})).sort((a,b)=>a.id.localeCompare(b.id)),[
      {id:ids.root,parent_id:null},{id:ids.noteA,parent_id:ids.folderA},{id:ids.noteB,parent_id:ids.folderB},{id:ids.nestedNote,parent_id:ids.inner},
    ].sort((a,b)=>a.id.localeCompare(b.id)));
    assert.ok(search.matches.every(match=>match.snippet.includes(marker)));
    for(const id of Object.values(ids)){
      const ownerRecord=await call("get_canvas_entity",{entity_id:id});
      const viewerRecord=await viewerCall("get_canvas_entity",{entity_id:id});
      assert.deepEqual(viewerRecord,ownerRecord);
    }

    stage.name="foreign-board isolation";
    const foreignBoard=await api(viewer.page,"boards",{title:"Scoped discovery foreign board"});assert.equal(foreignBoard.status,201);
    const foreignId=randomUUID();
    const foreignWriter=await connect(await authorize(viewer,foreignBoard.body.board_id,"board:read board:write","Foreign discovery fixture"));clients.push(foreignWriter);
    const foreign=success(await foreignWriter.callTool({name:"write_note",arguments:{board_id:foreignBoard.body.board_id,id:foreignId,title:"Foreign note",markdown:"foreign",note_type:"rectangle",x:0,y:0,parent_id:null}}));
    assert.equal(foreign.id,foreignId);
    for(const [name,args] of [["list_canvas_entities",{board_id:foreignBoard.body.board_id}], ["navigate",{board_id:foreignBoard.body.board_id,target:"root"}], ["get_canvas_entity",{board_id:foreignBoard.body.board_id,entity_id:foreignId}]]) {
      const denied=await viewerClient.callTool({name,arguments:args});assert.equal(denied.isError,true,name);assert.match(denied.content?.[0]?.text??"",/BOARD_ACCESS_DENIED/);
    }
    assert.equal(await viewerCall("get_canvas_entity",{entity_id:foreignId}),null);

    stage.name="native assistant parity";
    const nativeExpected=[...pages.map((result,index)=>({name:"list_canvas_entities",args:{offset:index*2,limit:2},expected:result})),
      ...[...rootPages.map((expected,index)=>({args:{parent_id:null,projection:"metadata",limit:2,...(index?{cursor:rootPages[index-1].next_cursor}:{})},expected})),
        ...nodePages.map((expected,index)=>({args:{kind:"node",node_type:"rectangle",projection:"metadata",limit:2,...(index?{cursor:nodePages[index-1].next_cursor}:{})},expected})),
        ...folderPages.map(expected=>({args:{parent_id:ids.folderA,projection:"metadata",limit:2},expected})),
        ...innerPages.map(expected=>({args:{parent_id:ids.inner,projection:"metadata",limit:2},expected})),
        ...emptyPages.map(expected=>({args:{parent_id:ids.empty,projection:"metadata",limit:2},expected})),
        {args:{parent_id:null,projection:"full",limit:10},expected:rootFull}].map(step=>({name:"list_canvas_entities",args:step.args,expected:step.expected})),
      ...[["root",navRoot],[ids.folderA,navA],[ids.folderB,navB],[ids.empty,navEmpty],[ids.inner,navInner], ["up",upInner]].map(([target,expected])=>({name:"navigate",args:{target},expected}))];
    const upIndex=nativeExpected.findIndex(step=>step.name==="navigate"&&step.args.target==="up");
    assert.equal(nativeExpected[upIndex-1].args.target,ids.inner);assert.equal(Math.floor(upIndex/4),Math.floor((upIndex-1)/4));
    let turn=0,batchCalls=0,completedBatches=0,awaitingResult=false;const nativeResults=[];const provider="https://api.openai.com/v1/chat/completions";
    const script=async route=>{
      try {
        const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
        const nativeTool=body.tools.find(tool=>tool.function.name==="list_canvas_entities");
        const nativeNavigate=body.tools.find(tool=>tool.function.name==="navigate");
        for(const field of ["parent_id","kind","node_type","projection","cursor"])assert.ok(field in nativeTool.function.parameters.properties,field);
        assert.ok("offset" in nativeTool.function.parameters.properties);
        assert.ok(!("current_folder" in nativeNavigate.function.parameters.properties));
        if(awaitingResult){const actual=JSON.parse(body.messages.at(-1).content);const prior=nativeExpected[turn-1];assert.deepEqual(actual,prior.expected);nativeResults.push(actual);awaitingResult=false;}
        if(batchCalls===4||turn===nativeExpected.length){batchCalls=0;completedBatches++;await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta:{content:"Scoped canvas discovery batch "+completedBatches+" complete."}}]})+"\n\ndata: [DONE]\n\n"});return;}
        const step=nativeExpected[turn];
        assert.ok(step,"unexpected model turn");
        const delta=step?{tool_calls:[{index:0,id:"scope-"+turn,type:"function",function:{name:step.name,arguments:JSON.stringify(step.args)}}]}:{content:"Scoped canvas discovery complete."};turn++;batchCalls++;awaitingResult=true;
        await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
      }catch(error){routeFailures.push(safeException(error));await route.fulfill({status:400,contentType:"application/json",body:JSON.stringify({error:{message:"Scoped discovery route assertion failed"}})});}
    };
    await page.route(provider,script);
    try {
      await navigateStyled(page,origin+"/boards/"+board);
      await page.getByRole("button",{name:"Model settings",exact:true}).click();
      await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
      await page.getByLabel("Provider API key").fill("synthetic-test-key");
      await page.getByRole("button",{name:"Done",exact:true}).click();
      for(let start=0;start<nativeExpected.length;start+=4){
        await expect(page.getByLabel("Ask this board")).toBeEnabled({timeout:30000});
        await page.getByLabel("Ask this board").fill(start===0?"Read all pages from this board.":"Continue the scoped canvas discovery proof.");
        await page.getByRole("button",{name:"Send",exact:true}).click();
        await expect(page.getByRole("log")).toContainText("Scoped canvas discovery batch "+(Math.floor(start/4)+1)+" complete.",{timeout:60000});
      }
      await expect(page.getByLabel("Ask this board")).toBeEnabled({timeout:30000});
      assert.equal(completedBatches,Math.ceil(nativeExpected.length/4));
      assert.equal(turn,nativeExpected.length);assert.equal(nativeResults.length,nativeExpected.length);assert.deepEqual(routeFailures,[]);
    } finally {await page.unroute(provider,script);}

    const result={boardId:board,entityIds:pageIds,pages:pages.map(({next_offset,entities})=>({next_offset,ids:entities.map(entity=>entity.id)})),
      navigation:{root:{child_count:navRoot.child_count,children:navRoot.children.map(({id})=>id)},folderA:{child_count:navA.child_count,children:navA.children.map(({id})=>id)},folderB:{child_count:navB.child_count,children:navB.children.map(({id})=>id)},empty:{child_count:navEmpty.child_count,children:[]},inner:{child_count:navInner.child_count,children:navInner.children.map(({id})=>id),upChildCount:upInner.child_count}},
      searchParents:search.matches.map(match=>({id:match.id,parent_id:match.parent_id})),foreignBoardDenied:true,foreignEntityHidden:true,
      scopedMetadata:{nativeMcpPages:nativeResults.length,rootPages:rootPages.length,nodePages:nodePages.length,rootCount:rootMeta.length,nodeCount:nodeMeta.length,folderACount:folderPages.flatMap(page=>page.entities).length,innerCount:innerPages.flatMap(page=>page.entities).length,emptyCount:emptyPages.flatMap(page=>page.entities).length},
      nativeMcpParity:true,nativeMcpCountsEqual:true,supportedContractsPass:true,missingFeatures:[],fullIssuePass:false};
    await save("scoped-canvas-discovery-result",result);
    console.log("SCOPED_CANVAS_DISCOVERY_PASS",JSON.stringify(result));return result;
  } catch(error) {
    await save("scoped-canvas-discovery-failure",{stage:stage.name,error:safeException(error),routeFailures});throw error;
  } finally {for(const connected of clients)await connected.close().catch(()=>{});}
}
