import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Rehearse shared mini-app state across authorized roles and iframe remounts. */
export async function sharedMiniAppStateProof({owner,editor,viewer,board,origin,api,save}){
  const opt={timeout:30000},noteId=randomUUID();
  const statePath="mini-app-state?board_id="+board+"&note_id="+noteId;
  const source='function Widget(){const [value,setValue]=React.useState(host.initialState?.value??"initial");return <div><button aria-label="Set shared state" onClick={()=>{const next="editor-latest";setValue(next);host.saveState({value:next})}}>Save latest shared value</button><div>Shared value: {value}</div></div>}';
  const style={type:"mini-app",angle:0,groupIds:[],fillStyle:"solid",strokeColor:"#94a3b8",strokeWidth:1.5,strokeStyle:"solid",backgroundColor:"#ffffff",roughness:0,roundness:1,opacity:100,fontFamily:"sans-serif",fontSize:"M",textAlign:"left",textColor:"#172033",textStyle:"normal"};
  const canvasNote={id:noteId,type:"note",version:1,graphUid:board,label:{markdown:"Shared mini-app state fixture"},content:{markdown:source},properties:{nodePosition:{type:"position",position:{x:120,y:100}},nodeSize:{type:"size",size:{width:520,height:320}},nodeZIndex:{type:"number",number:0}},style};
  const folder=randomUUID();
  const base=origin+"/boards/"+board,rootUrl=base+"?center="+noteId,folderUrl=base+"?root_id="+folder;
  const invite=async(person,role)=>{
    const issued=await api(owner.page,"invite",{board_id:board,role});assert.equal(issued.status,201);
    assert.equal((await api(person.page,"canvas?board_id="+board)).status,403);
    const token=new URL(issued.body.invite_url).searchParams.get("invite");
    assert.ok(token);
    const joined=await api(person.page,"join",{board_id:board,token});assert.equal(joined.status,200);
    assert.equal((await api(person.page,"canvas?board_id="+board)).body.role,role==="editor"?"member":"viewer");
  };
  const localRow=async page=>page.evaluate(async id=>{
    const request=indexedDB.open("dim0");
    const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
    try{
      if(!db.objectStoreNames.contains("mini_app_state"))return undefined;
      const tx=db.transaction("mini_app_state","readonly");const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});const row=await new Promise((resolve,reject)=>{const get=tx.objectStore("mini_app_state").get(id);get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error)});
      await done;
      return row?.state;
    }finally{db.close()}
  },noteId);
  await navigateStyled(owner.page,base);
  const before=await localRow(owner.page);
  await invite(editor,"editor");await invite(viewer,"viewer");
  {
    assert.equal((await api(owner.page,"canvas/create-folder",{board_id:board,id:folder,title:"Empty runtime folder",x:900,y:0,parent_id:null})).status,201);
    const creation=await api(owner.page,"canvas/create",{board_id:board,kind:"node",payload:canvasNote});
    assert.equal(creation.status,201);
    const initial=await api(owner.page,statePath);assert.equal(initial.status,200);assert.equal(initial.body.version,0);
    const ownerWrite=await api(owner.page,"mini-app-state",{board_id:board,note_id:noteId,expected_version:0,value:{mini_app_value:{value:"owner-seed"}}});
    assert.equal(ownerWrite.status,200);assert.equal(ownerWrite.body.version,1);
    const editorRead=await api(editor.page,statePath);assert.equal(editorRead.status,200);assert.deepEqual(editorRead.body.value,{value:"owner-seed"});
    const viewerRead=await api(viewer.page,statePath);assert.equal(viewerRead.status,200);assert.deepEqual(viewerRead.body.value,{value:"owner-seed"});
    assert.equal((await api(viewer.page,"mini-app-state",{board_id:board,note_id:noteId,expected_version:1,value:{mini_app_value:{value:"forbidden"}}})).status,403);

    const frame=page=>page.getByTestId("mini-app-iframe"),inner=page=>page.frameLocator('[data-testid="mini-app-iframe"]');
    await navigateStyled(owner.page,rootUrl);
    await expect(frame(owner.page)).toHaveCount(1,opt);
    await expect(inner(owner.page).getByText("Shared value: owner-seed",{exact:true})).toBeVisible(opt);
    // Changing layer genuinely unmounts the root iframe. A separate account
    // now writes through its own rendered widget, not the owner's API.
    await navigateStyled(owner.page,folderUrl);
    await expect(frame(owner.page)).toHaveCount(0,opt);
    await navigateStyled(editor.page,rootUrl);
    await expect(frame(editor.page)).toHaveCount(1,opt);
    await expect(inner(editor.page).getByText("Shared value: owner-seed",{exact:true})).toBeVisible(opt);
    const saveButton=inner(editor.page).getByRole("button",{name:"Set shared state",exact:true});
    const sharedWrite=editor.page.waitForResponse(response=>response.url().endsWith("/api/mini-app-state")&&response.request().method()==="POST");
    await saveButton.click();
    assert.equal((await sharedWrite).status(),200);
    await expect.poll(async()=>{const r=await api(owner.page,statePath);return r.body.version===2&&r.body.value?.value==="editor-latest";},opt).toBe(true);
    const stale=await api(owner.page,"mini-app-state",{board_id:board,note_id:noteId,expected_version:1,value:{mini_app_value:{value:"stale-overwrite"}}});
    assert.equal(stale.status,409);
    const unchanged=await api(owner.page,statePath);assert.equal(unchanged.body.version,2);assert.deepEqual(unchanged.body.value,{value:"editor-latest"});
    await navigateStyled(owner.page,rootUrl);
    await expect(frame(owner.page)).toHaveCount(1,opt);
    await expect(inner(owner.page).getByText("Shared value: editor-latest",{exact:true})).toBeVisible(opt);
    await navigateStyled(viewer.page,rootUrl);
    await expect(inner(viewer.page).getByText("Shared value: editor-latest",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>localRow(owner.page),opt).toEqual(before);
    assert.equal((await api(viewer.page,statePath)).body.version,2);
    const result={boardId:board,noteId,ownerWriteVersion:1,editorWriteVersion:2,viewerReadOnly:true,viewerWriteDenied:403,staleCasConflict:409,offscreenRemountReadLatest:true,localLegacyStateUnchanged:true};
    await save("shared-mini-app-state-result",result);
    console.log("SHARED_MINI_APP_STATE_PASS",JSON.stringify(result));
    return result;
  }
}
