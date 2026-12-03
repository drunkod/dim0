import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {geometry,inside,snapshot} from "./canvas-generation-proof.mjs";

export async function canvasOverviewEdgesProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence}){
  const page=owner.page,url=origin+"/boards/"+board,opt={timeout:30000},stages=[];
  const writer=await connect(await authorize(owner,board,"board:read board:write","Overview edge fixture"));
  let reader;
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const fit=()=>page.getByRole("button",{name:/Fit board|Показать всю доску/});
  const finite=async()=>{const g=await geometry(page);assert.ok([g.x,g.y,g.z].every(Number.isFinite)&&g.z>0);return g};
  async function checkFit(label,rows){
    await fit().click();
    await expect.poll(async()=>{const g=await finite();return rows.every(row=>inside(g,row.payload))},opt).toBe(true);
    const camera=await finite();stages.push({label,camera});await page.screenshot({path:join(evidence,"diagnostics",label+".png"),animations:"disabled"});
  }
  try{
    const invitation=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invitation.status,201);
    assert.equal((await api(viewer.page,"join",{board_id:board,token:new URL(invitation.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Independent overview reader"));
    const read=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
    await page.setViewportSize({width:1192,height:756});await navigateStyled(page,url);
    await expect(fit()).toBeVisible(opt);assert.deepEqual(await snapshot(page,api,board),[]);
    const empty=await finite();stages.push({label:"empty",camera:empty});
    const create=async(title,x,y)=>{const id=randomUUID();await call("write_note",{id,title,markdown:title,note_type:"rectangle",x,y});return read(id)};
    const one=await create("Single overview note",-320,-180);
    await expect.poll(async()=>{const g=await finite();return inside(g,one.payload)},opt).toBe(true);
    await checkFit("single-note",[one]);
    const two=await create("Disconnected negative note",-1000,-600),three=await create("Disconnected positive note",850,450);
    const rows=[one,two,three];
    await navigateStyled(page,url+"?center="+two.id);
    await expect.poll(async()=>{const g=await finite();const p=two.payload.properties.nodePosition.position,s=two.payload.properties.nodeSize.size;return g.z===1&&Math.abs((p.x+s.width/2-g.x)*g.z-g.width/2)<3&&Math.abs((p.y+s.height/2-g.y)*g.z-g.height/2)<3},opt).toBe(true);
    stages.push({label:"deep-linked-negative-node",camera:await finite()});
    await page.keyboard.press("Escape");await checkFit("negative-disconnected-desktop",rows);
    await page.setViewportSize({width:430,height:756});await expect.poll(async()=>{const g=await finite();return rows.every(r=>inside(g,r.payload))},opt).toBe(true);
    stages.push({label:"negative-disconnected-430",camera:await finite()});
    await page.screenshot({path:join(evidence,"diagnostics","negative-disconnected-430.png"),animations:"disabled"});
    for(const row of rows)assert.deepEqual(await read(row.id),row,"Fit board must not mutate canonical geometry or version");
    assert.equal((await snapshot(page,api,board)).length,3);
    const folderId=randomUUID(),folderTitle="Grouped service overview";
    const folder=await call("create_folder",{id:folderId,title:folderTitle,x:1600,y:0});
    const service=async(title,x,y)=>{const id=randomUUID();await call("write_note",{id,title,markdown:title,note_type:"rectangle",parent_id:folderId,x,y});return read(id)};
    const a=await service("Group service Alpha",-1200,-560),b=await service("Group service Beta",1300,520),c=await service("Separate service",0,0);
    const link=await call("link_notes",{id:randomUUID(),source_id:a.id,target_id:b.id});
    const groupId=randomUUID();
    await call("group_canvas_entities",{entities:[a,b].map(row=>({entity_id:row.id,expected_version:row.version})),mode:"group",group_id:groupId,request_id:randomUUID()});
    const grouped=await Promise.all([a.id,b.id,c.id].map(read));
    assert.deepEqual(grouped.slice(0,2).map(row=>row.payload.style.groupIds),[[groupId],[groupId]]);
    const canonical=await Promise.all([...rows.map(row=>row.id),folder.id,...grouped.map(row=>row.id),link.id].map(read));
    await page.setViewportSize({width:1192,height:756});
    const scoped=url+"?root_id="+folderId;
    await navigateStyled(page,scoped);await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===folderId,opt);
    await checkFit("grouped-folder-desktop",grouped);
    await page.setViewportSize({width:430,height:756});
    await expect.poll(async()=>{const g=await finite();return grouped.every(row=>inside(g,row.payload))},opt).toBe(true);
    const groupedCamera=await finite();stages.push({label:"grouped-folder-430",camera:groupedCamera});
    await page.screenshot({path:join(evidence,"diagnostics","grouped-folder-430.png"),animations:"disabled"});
    await page.reload({waitUntil:"load"});
    await expect.poll(async()=>{const g=await finite();return grouped.every(row=>inside(g,row.payload))},opt).toBe(true);
    await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===folderId,opt);
    assert.deepEqual(await Promise.all(canonical.map(row=>read(row.id))),canonical);
    await save("canvas-overview-grouped-folder-result",{folderId,groupId,grouped:grouped.map(row=>row.id),groupedCamera,canonicalUnchanged:true,
      desktopAnd430Fit:true,reload:true,linkedGroup:true,designerReadabilityApproval:false});
    await save("canvas-overview-edges-result",{passed:true,stages,canonicalUnchanged:true});
    console.log("CANVAS_OVERVIEW_EDGES_PASS");
  }finally{await Promise.allSettled([writer.close(),reader?.close()])}
}
