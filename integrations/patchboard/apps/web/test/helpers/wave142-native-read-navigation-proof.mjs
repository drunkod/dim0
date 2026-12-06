import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {navigateStyled} from "./styled-navigation.mjs";

const provider="https://api.openai.com/v1/chat/completions";
const byId=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));

/** Compare the real native agent and independently scoped SDK against one
 * committed graph. Only model transport is scripted. No native read may
 * mutate the canvas, and an unsuccessful navigation cannot change the cursor. */
export async function nativeReadNavigationParityProof({page,viewer,board,origin,reader,success,call,nativeTools,client,api}){
  const outer=randomUUID(),inner=randomUUID(),sheet=randomUUID(),child=randomUUID(),
    leaf=randomUUID(),deleted=randomUUID(),missing=randomUUID(),foreignFolder=randomUUID();
  await call("create_folder",{id:outer,title:"Read parity outer",x:20,y:20});
  await call("create_folder",{id:inner,title:"Read parity inner",x:20,y:20,parent_id:outer});
  await call("write_note",{id:sheet,title:"Read parity Sheet",markdown:"Root body",note_type:"sheet",x:420,y:20,parent_id:inner});
  const childInput={id:child,sheet_parent_id:sheet,title:"Child",markdown:"Child body",request_id:randomUUID()};
  await call("create_sheet_child",childInput);
  const leafInput={id:leaf,sheet_parent_id:child,title:"Leaf",markdown:"Exact nested body",request_id:randomUUID()};
  await call("create_sheet_child",leafInput);
  await call("write_note",{id:deleted,title:"Deleted parity",markdown:"Gone",x:0,y:0});
  await call("delete_canvas_entity",{entity_id:deleted,expected_version:1});
  // A genuinely existing foreign folder, under a different owner. Do not
  // substitute a random missing ID for cross-board isolation.
  const created=await api(viewer.page,"boards",{title:"Independent foreign board"});
  assert.equal(created.status,201);
  const foreignBoard=created.body.board_id;
  const foreign=await api(viewer.page,"canvas/create-folder",{board_id:foreignBoard,id:foreignFolder,title:"Foreign folder",x:0,y:0});
  assert.equal(foreign.status,201);
  const foreignBefore=(await api(viewer.page,"canvas/entity?board_id="+foreignBoard+"&entity_id="+foreignFolder)).body;
  assert.equal(foreignBefore.id,foreignFolder);
  const read=(name,args)=>reader.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const records=async()=>{
    const result=await api(page,"canvas?board_id="+board);
    assert.equal(result.status,200);
    return byId(result.body.entities);
  };
  const expectedLeaf=await read("get_canvas_entity",{entity_id:leaf});
  assert.equal(expectedLeaf.payload.sheetParentId,child);
  assert.equal(expectedLeaf.payload.content.markdown,leafInput.markdown);
  assert.equal((await read("get_canvas_entity",{entity_id:child})).payload.sheetParentId,sheet);
  assert.equal((await read("get_canvas_entity",{entity_id:sheet})).payload.parentId,inner);
  const expectedOuter=await read("navigate",{target:"up",current_folder:inner});
  const expectedInner=await read("navigate",{target:inner});
  assert.equal(expectedInner.folder_id,inner);
  assert.equal(expectedInner.parent_id,outer);
  assert.deepEqual(expectedInner.children.map(r=>r.id),[sheet]);
  assert.ok(!expectedInner.children.some(r=>r.id===child||r.id===leaf));
  for(const id of [missing,deleted,foreignFolder])
    assert.equal(await read("get_canvas_entity",{entity_id:id}),null);
  const reject=async(args,code)=>{
    const result=await reader.callTool({name:"navigate",arguments:{board_id:board,...args}});
    assert.equal(result.isError,true);assert.equal(result.content[0].text,code);
  };
  await reject({target:"up",current_folder:foreignFolder},"BOARD_ACCESS_DENIED");
  await reject({target:leaf},"INVALID_ENTITY");
  const wrongBoard=await client.callTool({name:"get_canvas_entity",arguments:{board_id:foreignBoard,entity_id:foreignFolder}});
  assert.equal(wrongBoard.isError,true);assert.equal(wrongBoard.content[0].text,"BOARD_ACCESS_DENIED");
  const before=await records();
  const expectedRoot=await read("navigate",{target:"up",current_folder:null});
  const failure=(tool,message)=>({ok:false,error:"tool_rejected",tool,message});
  const steps=[
    ["get_canvas_entity",{entity_id:missing},null],
    ["get_canvas_entity",{entity_id:deleted},null],
    ["get_canvas_entity",{entity_id:foreignFolder},null],
    ["navigate",{target:"up",current_folder:inner},expectedOuter],
    ["navigate",{target:inner},expectedInner],
    ["navigate",{target:"up",current_folder:foreignFolder},failure("navigate","BOARD_ACCESS_DENIED")],
    ["navigate",{target:leaf},failure("navigate","INVALID_ENTITY")],
    ["navigate",{target:"up"},expectedOuter],
    ["navigate",{target:"up",current_folder:null},expectedRoot],
    ["get_canvas_entity",{entity_id:leaf},expectedLeaf]
  ];
  // Native board assistant allows eight model rounds, including the final answer.
  // Multi-call rounds run tools in order; keep the cursor within the same user turn.
  const rounds=[steps.slice(0,3),steps.slice(3,5),steps.slice(5,7),steps.slice(7,8),steps.slice(8,10)];
  let turn=0;
  try{
    await page.bringToFront();
    // The prior parity proof leaves the owner on this board with an ephemeral model key.
    assert.equal(new URL(page.url()).pathname,"/boards/"+board);
    await expect(page.getByLabel("Ask this board")).toBeEnabled();
    await page.unroute(provider);
    await page.route(provider,async route=>{
      const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
      assert.deepEqual(body.tools.map(t=>t.function.name).sort(),nativeTools);
      if(turn>0){
        const previous=rounds[turn-1],results=body.messages.slice(-previous.length);
        for(let i=0;i<previous.length;i++){
          assert.equal(results[i].role,"tool");
          assert.deepEqual(JSON.parse(results[i].content),previous[i][2],previous[i][0]+" round "+turn);
        }
      }
      const round=rounds[turn++];
      const delta=round?{tool_calls:round.map((step,index)=>({index,id:"read-navigation-"+turn+"-"+index,type:"function",
        function:{name:step[0],arguments:JSON.stringify(step[1])}}))}:{content:"Scoped read and navigation parity complete."};
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await page.getByLabel("Ask this board").fill("Read only: check missing records, explicit folder targets and the exact nested Sheet.");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText("Scoped read and navigation parity complete.",{timeout:30000});
    assert.equal(turn,rounds.length+1);
    assert.deepEqual(await records(),before);
    assert.deepEqual((await api(viewer.page,"canvas/entity?board_id="+foreignBoard+"&entity_id="+foreignFolder)).body,foreignBefore);
    assert.deepEqual(await read("get_canvas_entity",{entity_id:leaf}),expectedLeaf);
    assert.equal((await read("navigate",{target:inner})).folder_id,inner);
    console.log("WAVE142_NATIVE_READ_NAVIGATION_PASS",JSON.stringify({
      missing:true,deleted:true,foreign:true,explicitCurrentFolder:true,explicitNullRoot:true,
      defaultCursor:true,failedCursorUnchanged:true,foreignDenied:true,sheetFolderDenied:true,
      nestedSheetRead:true,independentViewer:true,noCanvasWrites:true,scriptedProvider:true
    }));
  }finally{await page.unroute(provider).catch(()=>{});await navigateStyled(viewer.page,origin+"/boards/"+board);await page.bringToFront();}
}
