import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Proves stale selection cancellation, actual translation persistence, and native undo acceptance. */
export async function selectionActionProof({owner,editor,board,origin,api,authorize,connect,success,save,evidence,diagnostics,checkUndo=false}){
  const page=owner.page,opt={timeout:30000};
  const provider="https://api.openai.com/v1/chat/completions";
  const createPattern="**/patchboard-private/api/canvas/create-answer-diagram";
  const writePattern="**/patchboard-private/api/canvas/write-note";
  const folder=randomUUID(),first=randomUUID(),second=randomUUID(),unrelated=randomUUID();
  const fixtureText={first:"Source producer",second:"Source consumer",unrelated:"Unrelated fixture note"};
  let expectedFirstBody=fixtureText.first;
  const plan={nodes:[
    {id:"a",title:"Drawn producer",markdown:"Drawn producer",x:35,y:45,width:220,height:140,node_type:"rectangle",style:{backgroundColor:"#a5d8ff",strokeColor:"#1e40af",textColor:"#010203",strokeWidth:3,strokeStyle:"dashed",fillStyle:"solid",fontSize:"L",textAlign:"center",roundness:3}},
    {id:"b",title:"Drawn consumer",markdown:"Drawn consumer",x:345,y:125,width:230,height:180,node_type:"ellipse",style:{backgroundColor:"#bbf7d0",strokeColor:"#1e40af",textColor:"#010203",strokeWidth:3,strokeStyle:"dashed",fillStyle:"solid",fontSize:"M",textAlign:"center",roundness:3}}],
    links:[{source:"a",target:"b",label:"flows",style:{strokeColor:"#166534",strokeWidth:2,strokeStyle:"dotted",pathStyle:"straight",sourceArrowhead:"none",targetArrowhead:"arrow-filled"}}]};
  let ownerWriter,editorWriter,editorReader,modelCalls=0,commands=[],receipts=[],writes=[],writeReceipts=[],errors=[],staleRequestId,diagramRequestId;
  const guarded=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));await route.abort().catch(()=>{});}};
  const reply=(route,delta)=>route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  let releaseModel;
  const modelGate=new Promise(resolve=>{releaseModel=resolve;});
  const call=(client,name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const list=client=>call(client,"list_canvas_entities",{limit:500}).then(result=>result.entities);
  const read=(client,id)=>call(client,"get_canvas_entity",{entity_id:id});
  const model=guarded(async route=>{
    const body=route.request().postDataJSON();
    const message=body.messages.at(-1)?.content??"";
    assert.ok(message.includes(first)&&message.includes(second),"model fixture must include both selected source IDs");
    assert.ok(message.includes(expectedFirstBody)&&message.includes(fixtureText.second),"model fixture must include both current source bodies");
    modelCalls++;
    if(!checkUndo&&modelCalls===1){
      assert.deepEqual(body.tools?.map(tool=>tool.function.name),["plan_answer_diagram"]);
      await modelGate;
      const delta={tool_calls:[{index:0,id:"stale-draw-fixture",type:"function",function:{name:"plan_answer_diagram",arguments:JSON.stringify(plan)}}]};
      await reply(route,delta);
      return;
    }
    assert.equal(modelCalls,checkUndo?1:2,"only one model call is allowed for each acceptance action");
    assert.ok(!body.tools?.length,"translation must not offer function tools");
    assert.ok(message.includes('"language":"French"')||message.includes('French'),"translation fixture must specify French");
    assert.ok(message.includes(expectedFirstBody)&&message.includes(fixtureText.second),"translation must use the current canonical source bodies");
    assert.notEqual(body.stream,true);
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({id:"fixture-translation",object:"chat.completion",created:1,model:"fixture-model",choices:[{index:0,message:{role:"assistant",content:"Traduction de test: producteur et consommateur."},finish_reason:"stop"}]})});
  });
  const captureCreate=guarded(async route=>{
    commands.push(route.request().postDataJSON());
    const response=await route.fetch();
    receipts.push({status:response.status(),body:await response.json()});
    await route.fulfill({response});
  });
  const captureWrite=guarded(async route=>{
    writes.push(route.request().postDataJSON());
    const response=await route.fetch();
    writeReceipts.push({status:response.status(),body:await response.json()});
    await route.fulfill({response});
  });
  const canonical=e=>({id:e.id,kind:e.kind,version:e.version,payload:e.payload});
  const ids=entities=>entities.map(entity=>entity.id).sort();
  const configureModel=async()=>{
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByLabel("Remember provider keys on this device").check();
    await page.getByRole("button",{name:"Done",exact:true}).click();
  };
  const openFolder=async()=>{
    await page.setViewportSize({width:1440,height:900});
    await navigateStyled(page,origin+"/boards/"+board+"?root_id="+folder+"&center="+first+","+second);
    await expect(page.getByRole("dialog")).toHaveCount(0,opt);
    await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
    const host=page.locator("[data-canvas-host]");
    await expect(host).toBeVisible(opt);
    const source=await read(ownerWriter,first),p=source.payload.properties;
    const shape={...p.nodePosition.position,...p.nodeSize.size};
    const center=()=>host.evaluate((el,s)=>{const r=el.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(el.children[1]).transform);return {x:r.left+m.e+(s.x+s.width/2)*m.a,y:r.top+m.f+(s.y+s.height/2)*m.d}},shape);
    await expect.poll(async()=>{const point=await center();return point.x>80&&point.x<1360&&point.y>100&&point.y<800},opt).toBe(true);
    return {host,center};
  };
  const openMenu=async(action)=>{
    const {center}=await openFolder(),point=await center();
    await page.mouse.click(point.x,point.y,{button:"right"});
    const menu=page.getByRole("menuitem",{name:action.menu,exact:true});
    await expect(menu).toBeVisible(opt);
    await menu.hover();
    const item=page.getByRole("menuitem",{name:action.item});
    await expect(item).toBeVisible(opt);
    await item.click();
  };
  const fixtureBase=async()=>{
    await call(ownerWriter,"create_folder",{id:folder,title:"Selection action QA",x:0,y:0,parent_id:null});
    await call(ownerWriter,"write_note",{id:first,title:"Source A",markdown:fixtureText.first,note_type:"rectangle",x:100,y:100,parent_id:folder});
    await call(ownerWriter,"write_note",{id:second,title:"Source B",markdown:fixtureText.second,note_type:"rectangle",x:650,y:100,parent_id:folder});
    await call(ownerWriter,"write_note",{id:unrelated,title:"Unrelated",markdown:fixtureText.unrelated,note_type:"rectangle",x:100,y:450,parent_id:folder});
  };
  const pendingRequestPresent=()=>page.evaluate(requestId=>Object.keys(sessionStorage).filter(key=>key.startsWith("jazz-selection-diagram:v1:")).some(key=>{
    const value=sessionStorage.getItem(key);return value?.includes(requestId);
  }),diagramRequestId);
  const trace=(stage,detail)=>save("selection-"+stage+"-trace",detail);
  try{
    assert.notEqual(owner.identity.accountId,editor.identity.accountId);
    ownerWriter=await connect(await authorize(owner,board,"board:read board:write","Selection action owner"));
    await fixtureBase();
    const invite=await api(page,"invite",{board_id:board,role:"editor"});
    assert.equal(invite.status,201);
    assert.equal((await api(editor.page,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    editorWriter=await connect(await authorize(editor,board,"board:read board:write","Independent selection editor"));
    editorReader=await connect(await authorize(editor,board,"board:read","Independent selection readback"));
    let originalSources=await Promise.all([first,second].map(id=>read(editorWriter,id)));
    assert.deepEqual(originalSources.map(record=>record.version),[1,1]);
    await navigateStyled(page,origin+"/boards/"+board+"?root_id="+folder);
    await configureModel();
    await page.route(provider,model);

    if(!checkUndo){
      await page.route(createPattern,captureCreate);
      await diagnostics.step(page,"Selection action stale Draw is canceled after an editor CAS",null,async()=>{
        const baseline=await list(editorReader);
        await openMenu({menu:"AI",item:/^Draw \(beta\)/i});
        await expect.poll(()=>modelCalls+errors.length,opt).toBeGreaterThan(0);
        assert.deepEqual(errors,[]);
        staleRequestId=randomUUID();
        const edited=await call(editorWriter,"patch_canvas_entity",{entity_id:first,expected_version:originalSources[0].version,request_id:staleRequestId,field_patch:{content_markdown:"Source A edited while model pending"}});
        expectedFirstBody="Source A edited while model pending";
        assert.equal(edited.version,originalSources[0].version+1);
        await expect.poll(async()=>{const current=await read(editorReader,first);return current.version===edited.version&&current.payload.content.markdown==="Source A edited while model pending"},opt).toBe(true);
        releaseModel();
        await expect.poll(()=>receipts.length+errors.length,opt).toBeGreaterThan(0);
        assert.deepEqual(errors,[]);
        assert.equal(modelCalls,1);assert.equal(commands.length,1);assert.equal(receipts.length,1);
        const command=commands[0],receipt=receipts[0];
        diagramRequestId=command.request_id;
        assert.equal(command.kind,"Drawify");
        const submitted=[...command.source_versions].sort((a,b)=>a.entity_id.localeCompare(b.entity_id));
        assert.deepEqual(submitted,[{entity_id:first,expected_version:originalSources[0].version},{entity_id:second,expected_version:originalSources[1].version}].sort((a,b)=>a.entity_id.localeCompare(b.entity_id)));
        assert.equal(receipt.status,409);assert.equal(receipt.body.error,"DIAGRAM_REQUEST_CANCELED");
        await expect.poll(async()=>ids(await list(editorReader)).join(","),opt).toBe(ids(baseline).join(","));
        const after=await list(editorReader),editedSource=await read(editorReader,first);
        assert.equal(editedSource.updatedBy,editor.identity.accountId);
        const expected=baseline.map(entity=>canonical(entity.id===first?editedSource:entity)).sort((a,b)=>a.id.localeCompare(b.id));
        assert.deepEqual(after.map(canonical).sort((a,b)=>a.id.localeCompare(b.id)),expected);
        assert.ok(!ids(after).some(id=>[...command.nodes,...command.links].some(item=>item.id===id)),"stale plan created no generated IDs");
        await expect(page.getByText("Could not complete the action.",{exact:true})).toBeVisible(opt);
        await expect.poll(pendingRequestPresent,opt).toBe(false);
        await page.screenshot({path:join(evidence,"diagnostics","selection-stale-result.png"),animations:"disabled"});
        await save("selection-stale-result",{passed:true,sourceVersions:submitted,editorVersion:edited.version,responseStatus:receipt.status,responseCode:receipt.body.error,noGeneratedEntities:true});
        await trace("stale",{modelCalls,command,receipt,requestId:staleRequestId,editedVersion:edited.version,entityIds:ids(after)});
        console.log("SELECTION_STALE_PASS");
      });
      await page.unroute(createPattern,captureCreate);
    }

    await page.route(writePattern,captureWrite);
    await diagnostics.step(page,"Selection Translate writes one real French sheet",null,async()=>{
      originalSources=await Promise.all([first,second].map(id=>read(editorReader,id)));
      const unrelatedBefore=await read(editorReader,unrelated),before=await list(editorReader);
      const priorCalls=modelCalls;
      await openMenu({menu:"Translate",item:/French/i});
      await expect.poll(()=>writeReceipts.length+errors.length,opt).toBeGreaterThan(0);
      assert.deepEqual(errors,[]);
      assert.equal(modelCalls,priorCalls+1);assert.equal(writes.length,1);assert.equal(writeReceipts.length,1);
      const write=writeReceipts[0];assert.equal(write.status,201);
      assert.equal(writes[0].title,"Translation (French)");
      assert.equal(writes[0].markdown,"Traduction de test: producteur et consommateur.");
      assert.equal(writes[0].note_type,"sheet");assert.equal(writes[0].parent_id,folder);
      const newEntities=(await list(editorReader)).filter(entity=>!before.some(previous=>previous.id===entity.id));
      assert.equal(newEntities.length,1);assert.equal(newEntities[0].id,write.body.id);
      const translated=await read(editorReader,newEntities[0].id);
      assert.equal(translated.version,1);assert.equal(translated.payload.style.type,"sheet");assert.equal(translated.payload.parentId,folder);
      assert.equal(translated.payload.label.markdown,"Translation (French)");
      assert.equal(translated.payload.content.markdown,"Traduction de test: producteur et consommateur.");
      assert.deepEqual(await Promise.all([first,second].map(id=>read(editorReader,id))),originalSources);
      assert.deepEqual(await read(editorReader,unrelated),unrelatedBefore);
      assert.equal((await list(editorReader)).filter(entity=>entity.kind==="link"&&!before.some(previous=>previous.id===entity.id)).length,0);
      await save("selection-translation-result",{passed:true,id:translated.id,version:translated.version,title:translated.payload.label.markdown,markdown:translated.payload.content.markdown,noteType:translated.payload.style.type,parentId:folder,sourceRecordsUnchanged:true,unrelatedUnchanged:true,newLinks:0});
      await trace("translation",{modelCalls,write:writes[0],receipt:write,translated:canonical(translated),sources:originalSources.map(canonical)});
      console.log("SELECTION_TRANSLATE_PASS");

      if(checkUndo){
        const unrelatedCurrent=await read(editorReader,unrelated),editRequest=randomUUID();
        const edited=await call(editorWriter,"patch_canvas_entity",{entity_id:unrelated,expected_version:unrelatedCurrent.version,request_id:editRequest,field_patch:{content_markdown:"Unrelated note edited before Undo"}});
        assert.equal(edited.version,unrelatedCurrent.version+1);
        const currentUnrelated=await read(editorReader,unrelated);
        assert.equal(currentUnrelated.version,edited.version);
        assert.equal(currentUnrelated.updatedBy,editor.identity.accountId);
        assert.equal(currentUnrelated.payload.content.markdown,"Unrelated note edited before Undo");
        // Rectangle bodies are painted on canvas, not represented by DOM text.
        // Fit without reloading the canvas or clearing its local undo history.
        await page.getByRole("button",{name:"Fit board",exact:true}).click();
        const host=page.locator("[data-canvas-host]");
        const p=currentUnrelated.payload.properties;
        const shape={...p.nodePosition.position,...p.nodeSize.size};
        const point=()=>host.evaluate((el,s)=>{const r=el.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(el.children[1]).transform);return {x:r.left+m.e+(s.x+s.width/2)*m.a,y:r.top+m.f+(s.y+s.height/2)*m.d}},shape);
        await expect.poll(async()=>{const v=await point();return v.x>180&&v.x<1240&&v.y>130&&v.y<790},opt).toBe(true);
        const center=await point();
        await page.mouse.dblclick(center.x,center.y);
        const bodyEditor=host.locator("textarea").filter({visible:true});
        await expect(bodyEditor).toHaveValue("Unrelated note edited before Undo",opt);
        await bodyEditor.press("Escape");
        await expect(bodyEditor).toHaveCount(0,opt);
        assert.deepEqual(await read(editorReader,unrelated),currentUnrelated);
        const undo=page.getByRole("button",{name:"Undo",exact:true});
        await expect(undo).toBeVisible(opt);
        const enabled=await undo.isEnabled();
        const preUndo={passed:enabled,enabled,translatedId:translated.id,unrelatedVersion:edited.version,sourceIds:[first,second]};
        await save("selection-undo-precondition",preUndo);
        if(!enabled){
          await save("selection-undo-result",{passed:false,reason:"Undo disabled after canonical translation",...preUndo});
          throw new Error("Undo disabled after canonical translation");
        }
        await undo.click();
        await expect.poll(async()=>!(await list(editorReader)).some(entity=>entity.id===translated.id),opt).toBe(true);
        const remaining=await list(editorReader);
        const survivors=before.map(entity=>entity.id).sort();
        assert.deepEqual(ids(remaining),survivors);
        assert.equal((await read(editorReader,unrelated)).payload.content.markdown,"Unrelated note edited before Undo");
        assert.deepEqual(await Promise.all([first,second].map(id=>read(editorReader,id))),originalSources);
        await navigateStyled(page,origin+"/boards/"+board+"?root_id="+folder+"&center="+first+","+second+","+unrelated);
        await expect.poll(async()=>!(await list(editorReader)).some(entity=>entity.id===translated.id),opt).toBe(true);
        assert.deepEqual(ids(await list(editorReader)),survivors);
        await save("selection-undo-result",{passed:true,translatedId:translated.id,survivors,unrelatedVersion:edited.version,reload:true});
        console.log("SELECTION_UNDO_PASS");
      }else{
        await navigateStyled(page,origin+"/boards/"+board+"?root_id="+folder+"&center="+first+","+second+","+unrelated+","+translated.id);
        assert.deepEqual(ids(await list(editorReader)),[...before.map(entity=>entity.id),translated.id].sort());
      }
      await page.screenshot({path:join(evidence,"diagnostics","selection-translation-result.png"),animations:"disabled"});
    });
  }catch(error){
    await trace("failure",{message:String(error),modelCalls,commands,receipts,writes,writeReceipts,errors}).catch(()=>{});
    if(page)await page.screenshot({path:join(evidence,"diagnostics","selection-action-failure.png"),animations:"disabled"}).catch(()=>{});
    throw error;
  }finally{
    releaseModel();
    await page.unroute(provider,model).catch(()=>{});
    await page.unroute(createPattern,captureCreate).catch(()=>{});
    await page.unroute(writePattern,captureWrite).catch(()=>{});
    await editorReader?.close();await editorWriter?.close();await ownerWriter?.close();
  }
}
