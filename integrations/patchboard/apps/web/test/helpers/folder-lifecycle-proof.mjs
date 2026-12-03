import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {join} from "node:path";
import {folderScaleProof} from "./folder-scale-proof.mjs";

export async function folderLifecycleProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence}){
  const page=owner.page,other=viewer.page,url=origin+"/boards/"+board,opt={timeout:30000};
  const writer=await connect(await authorize(owner,board,"board:read board:write","Six-folder lifecycle writer"));
  let reader;
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  try{
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    assert.equal((await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Six-folder lifecycle viewer"));
    const read=(name,args)=>reader.callTool({name,arguments:{board_id:board,...args}}).then(success);
    const get=entity_id=>read("get_canvas_entity",{entity_id});
    const nav=target=>read("navigate",{target});
    const folders=[];
    for(let i=0;i<6;i++){
      const id=randomUUID(),title="Service folder "+(i+1);
      const created=await call("create_folder",{id,title,x:(i%3)*400,y:Math.floor(i/3)*280});
      assert.equal(created.id,id);
      const canonical=await get(id);
      assert.equal(canonical.id,id);assert.equal(canonical.version,1);assert.equal(canonical.payload.label.markdown,title);
      folders.push(canonical);
    }
    const root=await nav("root");
    assert.equal(root.child_count,6);
    assert.deepEqual(root.children.map(row=>row.id).sort(),folders.map(row=>row.id).sort());
    const notes=[];
    for(let i=0;i<folders.length;i++){
      const id=randomUUID(),title="Service note "+(i+1);
      const created=await call("write_note",{id,title,markdown:title,note_type:"sheet",parent_id:folders[i].id,x:550,y:0});
      assert.equal(created.id,id);
      const canonical=await get(id);
      assert.equal(canonical.id,id);assert.equal(canonical.version,1);assert.equal(canonical.payload.parentId,folders[i].id);
      assert.equal(canonical.payload.label.markdown,title);assert.equal(canonical.payload.content.markdown,title);
      notes.push(canonical);
    }
    const appletId=randomUUID(),title="Movable stateful counter";
    const source='<Widget state={{ count: 0 }} persist><div><button onClick={set("count", count + 1)}>Increment</button><span data-testid="jazz-shared-count">{count}</span></div></Widget>';
    const appletCreated=await call("create_canvas_entity",{kind:"node",payload:{id:appletId,graphUid:board,type:"note",version:1,parentId:folders[0].id,
      label:{markdown:title},content:{markdown:source},style:{type:"applet"},properties:{nodePosition:{type:"position",position:{x:0,y:0}},nodeSize:{type:"size",size:{width:480,height:300}},nodeZIndex:{type:"number",number:1}}}});
    assert.equal(appletCreated.id,appletId);
    const applet=await get(appletId);
    assert.equal(applet.id,appletId);assert.equal(applet.version,1);assert.equal(applet.payload.parentId,folders[0].id);
    assert.equal(applet.payload.content.markdown,source);assert.equal(applet.payload.label.markdown,title);
    const folderUrl=id=>url+"?root_id="+id;
    const appletRoot=p=>p.locator('[data-node-id="'+appletId+'"] .applet-root');
    await page.setViewportSize({width:1192,height:756});
    for(let i=0;i<folders.length;i++){
      const folder=folders[i],folderTitle=folder.payload.label.markdown;
      await navigateStyled(page,folderUrl(folder.id));
      await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===folder.id,opt);
      await expect(page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folderTitle,opt);
      const inside=await nav(folder.id);
      assert.equal(inside.child_count,i===0?2:1);
      assert.ok(inside.children.some(row=>row.id===notes[i].id));
      await page.reload({waitUntil:"load"});
      await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===folder.id,opt);
      await expect(page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folderTitle,opt);
      const up=await read("navigate",{target:"up",current_folder:folder.id});assert.equal(up.folder_id,null);
    }
    await navigateStyled(page,folderUrl(folders[0].id)+"&center="+appletId);
    const ownerRoot=appletRoot(page);
    await expect(ownerRoot.getByTestId("jazz-shared-count")).toHaveText("0",opt);
    await ownerRoot.getByText("Increment",{exact:true}).evaluate(el=>el.click());
    await expect.poll(async()=> (await read("get_applet_state",{note_id:appletId})).version,opt).toBe(1);
    const state=await read("get_applet_state",{note_id:appletId});
    assert.deepEqual(state.value,{count:1});
    const initial=await get(appletId);assert.deepEqual(initial,applet);
    const move={entities:[{entity_id:appletId,expected_version:initial.version}],parent_id:folders[5].id,request_id:randomUUID()};
    const receipt=await call("move_canvas_entities",move),moved=await get(appletId);
    assert.deepEqual(moved.payload,{...initial.payload,version:initial.version+1,parentId:folders[5].id});
    assert.equal(moved.version,initial.version+1);
    assert.deepEqual(await call("move_canvas_entities",move),{...receipt,replayed:true});
    assert.deepEqual(await read("get_applet_state",{note_id:appletId}),state);
    await navigateStyled(page,folderUrl(folders[0].id));
    await expect(appletRoot(page)).toHaveCount(0,opt);
    assert.deepEqual((await nav(folders[0].id)).children.map(row=>row.id),[notes[0].id]);
    await navigateStyled(page,folderUrl(folders[5].id)+"&center="+appletId);
    await expect(appletRoot(page).getByTestId("jazz-shared-count")).toHaveText("1",opt);
    await page.reload({waitUntil:"load"});
    await expect(appletRoot(page).getByTestId("jazz-shared-count")).toHaveText("1",opt);
    await other.setViewportSize({width:1192,height:756});await navigateStyled(other,folderUrl(folders[5].id)+"&center="+appletId);
    await expect(appletRoot(other).getByTestId("jazz-shared-count")).toHaveText("1",opt);
    await other.reload({waitUntil:"load"});
    await expect(appletRoot(other).getByTestId("jazz-shared-count")).toHaveText("1",opt);
    assert.equal((await nav(folders[5].id)).child_count,2);
    assert.deepEqual(await get(appletId),moved);assert.deepEqual(await read("get_applet_state",{note_id:appletId}),state);
    for(const row of [...folders,...notes])assert.deepEqual(await get(row.id),row);
    const all=(await read("list_canvas_entities",{limit:500})).entities;assert.equal(all.length,13);
    await page.screenshot({path:join(evidence,"diagnostics","folder-lifecycle-owner.png")});
    await other.screenshot({path:join(evidence,"diagnostics","folder-lifecycle-viewer.png")});
    await save("folder-lifecycle-result",{board,folders:folders.map(row=>row.id),appletId,parentId:folders[5].id,version:moved.version,stateVersion:state.version,
      sixFoldersReloaded:true,oldLayerEmptyOfApplet:true,ownerAndViewerReadback:true,independentMcp:true,exactReplay:true,allOtherRecordsUnchanged:true});
    await folderScaleProof({page,other,board,call,read,writer,nav,get,folders,notes,appletId,folderUrl,save,evidence});
    console.log("FOLDER_LIFECYCLE_PASS");
  }finally{await Promise.allSettled([writer.close(),reader?.close()])}
}
