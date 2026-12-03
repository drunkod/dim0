import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";

// #50: the actual mock-lab cardinality, not a smaller substitute. Every card
// begins at root, has persisted state, and moves with the same ID and source.
export async function folderScaleProof({page,other,board,call,read,writer,nav,get,folders,notes,appletId,folderUrl,save,evidence}){
  const sizes=[7,7,6,6,6,6],groups=[],opt={timeout:30000};
  const source='<Widget state={{ count: 0 }} persist><div><Button onClick={set("count", count + 1)}>Increment service</Button><span data-testid="wave46-count">{count}</span></div></Widget>';
  // Use the canonical supported Chart shape from the shared applet guide.
  const chartSource='<Widget state={{ count: 0 }} data={{ labels: ["A", "B", "C"], values: [10, 20, 30] }} persist><div><Button onClick={set("count", count + 1)}>Increment service</Button><span data-testid="wave46-count">{count}</span><Chart type="bar" data={{ labels: labels, datasets: [{ label: "Services", data: values }] }} height={140} /></div></Widget>';
  const denied=await writer.callTool({name:"write_note",arguments:{board_id:board,id:randomUUID(),title:"Invalid applet",markdown:"<Widget><Nope/></Widget>",note_type:"applet",x:0,y:0,parent_id:null}});
  assert.equal(denied.isError,true);
  assert.match(JSON.stringify(denied),/APPLET_SOURCE_INVALID/);
  let index=0;
  for(let f=0;f<sizes.length;f++){
    const cards=[];
    for(let i=0;i<sizes[f];i++){
      const n=index++,id=randomUUID(),title="Mock service "+(n+1),markdown=n===0?chartSource:source;
      const created=await call("write_note",{id,title,markdown,note_type:"applet",parent_id:null,x:1200+i*820,y:2000+f*560});
      assert.equal(created.id,id);
      const before=await get(id);
      assert.equal(before.version,1);assert.equal(before.payload.parentId,undefined);
      assert.equal(before.payload.content.markdown,markdown);assert.equal(before.payload.label.markdown,title);
      const state=await call("update_applet_state",{note_id:id,expected_version:0,value:{count:n+1}});
      assert.equal(state.version,1);assert.deepEqual(state.value,{count:n+1});
      assert.deepEqual(await read("get_applet_state",{note_id:id}),state);
      cards.push({before,state});
    }
    const linkId=randomUUID();
    await call("link_notes",{id:linkId,source_id:cards[0].before.id,target_id:cards[1].before.id});
    const link=await get(linkId);
    assert.equal(link.payload.parentId,undefined);
    groups.push({cards,link});
  }
  assert.equal(index,38);
  const rootIds=[...folders.map(row=>row.id),...groups.flatMap(g=>[...g.cards.map(c=>c.before.id),g.link.id])];
  assert.deepEqual((await nav("root")).children.map(row=>row.id).sort(),rootIds.sort());

  // A connected card cannot be moved alone; a stale selection also changes nothing.
  const first=groups[0],rootRecords=[...first.cards.map(c=>c.before),first.link];
  const moveArgs=(rows,parent_id)=>({entities:rows.map(r=>({entity_id:r.id,expected_version:r.version})),parent_id,request_id:randomUUID()});
  const reject=async args=>{
    const response=await writer.callTool({name:"move_canvas_entities",arguments:{board_id:board,...args}});
    assert.equal(response.isError,true);
    for(const row of rootRecords)assert.deepEqual(await get(row.id),row);
  };
  await reject(moveArgs([first.cards[0].before],folders[0].id));
  const stale=moveArgs(rootRecords,folders[0].id);stale.entities[0].expected_version++;
  await reject(stale);

  // The actual supported applet and chart render at root before moving.
  const rootCard=first.cards[0],rootId=rootCard.before.id;
  const applet=(p,id)=>p.locator('[data-node-id="'+id+'"] .applet-root');
  await navigateStyled(page,folderUrl(folders[0].id).split("?")[0]+"?center="+rootId);
  await expect(applet(page,rootId).getByTestId("wave46-count")).toHaveText("1",opt);
  await expect(applet(page,rootId).locator("canvas")).toBeVisible(opt);
  await applet(page,rootId).getByText("Increment service",{exact:true}).evaluate(el=>el.click());
  await expect.poll(async()=> (await read("get_applet_state",{note_id:rootId})).version,opt).toBe(2);
  rootCard.state=await read("get_applet_state",{note_id:rootId});
  assert.deepEqual(rootCard.state.value,{count:2});
  await page.screenshot({path:join(evidence,"diagnostics","folder-scale-root-chart.png")});

  const receipts=[];
  for(let f=0;f<groups.length;f++){
    const g=groups[f],folder=folders[f],records=[...g.cards.map(c=>c.before),g.link];
    const command=moveArgs(records,folder.id);
    const receipt=await call("move_canvas_entities",command);
    assert.equal(receipt.replayed,false);assert.equal(receipt.entities.length,records.length);
    assert.deepEqual(await call("move_canvas_entities",command),{...receipt,replayed:true});
    for(const row of records){
      const after=await get(row.id);
      assert.equal(after.id,row.id);assert.equal(after.version,row.version+1);
      assert.deepEqual(after.payload,{...row.payload,version:row.version+1,parentId:folder.id});
      assert.deepEqual(receipt.entities.find(e=>e.id===row.id),{id:row.id,version:row.version+1,updatedBy:after.updatedBy,parent_id:folder.id});
    }
    for(const c of g.cards)assert.deepEqual(await read("get_applet_state",{note_id:c.before.id}),c.state);
    const expected=[notes[f].id,...records.map(row=>row.id),...(f===5?[appletId]:[])].sort();
    assert.deepEqual((await nav(folder.id)).children.map(row=>row.id).sort(),expected);
    receipts.push(receipt.receiptId);
  }
  assert.deepEqual((await nav("root")).children.map(row=>row.id).sort(),folders.map(row=>row.id).sort());
  // A nonempty folder has a deliberate refusal contract, not an orphaning delete.
  const folderBefore=await get(folders[0].id);
  const refused=await writer.callTool({name:"delete_canvas_entity",arguments:{board_id:board,entity_id:folderBefore.id,expected_version:folderBefore.version}});
  assert.equal(refused.isError,true);assert.match(JSON.stringify(refused),/FOLDER_NOT_EMPTY/);
  assert.deepEqual(await get(folderBefore.id),folderBefore);

  // Sample an actual persisted interactive card in every folder in the independent
  // Viewer browser, then reload. All 38 source/state/ID records and six links are
  // checked through the independent read-only MCP session after those reloads.
  for(let f=0;f<groups.length;f++){
    const folder=folders[f],card=groups[f].cards[0],id=card.before.id;
    const secondId=groups[f].cards[1].before.id;
    await navigateStyled(other,folderUrl(folder.id)+"&center="+id+","+secondId);
    await expect(other.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folder.payload.label.markdown,opt);
    await expect(applet(other,id).getByTestId("wave46-count")).toHaveText(String(card.state.value.count),opt);
    if(f===0)await expect(applet(other,id).locator("canvas")).toBeVisible(opt);
    // A one-shot center link is consumed. Reload may legitimately restore overview
    // LOD instead of a mounted interactive view. Verify the reloaded scope and
    // durable state first, then explicitly fit the connected pair to inspect it.
    await other.reload({waitUntil:"load"});
    await expect(other).toHaveURL(u=>u.searchParams.get("root_id")===folder.id,opt);
    await expect(other.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folder.payload.label.markdown,opt);
    assert.deepEqual(await read("get_applet_state",{note_id:id}),card.state);
    await navigateStyled(other,folderUrl(folder.id)+"&center="+id+","+secondId);
    await expect(other).toHaveURL(u=>u.searchParams.get("root_id")===folder.id,opt);
    await expect(applet(other,id).getByTestId("wave46-count")).toHaveText(String(card.state.value.count),opt);
    if(f===0)await expect(applet(other,id).locator("canvas")).toBeVisible(opt);
    await other.screenshot({path:join(evidence,"diagnostics","folder-scale-"+(f+1)+".png")});
    console.log("FOLDER_SCALE_VIEWER_RELOAD_PASS",f+1);
    const records=[...groups[f].cards.map(c=>c.before),groups[f].link];
    for(const row of records){
      const actual=await get(row.id);
      assert.equal(actual.id,row.id);assert.equal(actual.version,row.version+1);
      assert.deepEqual(actual.payload,{...row.payload,version:row.version+1,parentId:folder.id});
    }
    for(const c of groups[f].cards)assert.deepEqual(await read("get_applet_state",{note_id:c.before.id}),c.state);
  }
  // Metadata pages have a character budget even when limit is 500. Follow
  // the stable cursor without changing filters; verify the exact full ID set.
  const all=[],seenCursors=new Set();
  let cursor=null,inventoryPages=0;
  do{
    const result=await read("list_canvas_entities",{limit:500,projection:"metadata",...(cursor===null?{}:{cursor})});
    assert.equal(result.projection,"metadata");
    assert.equal(result.has_more,result.next_cursor!==null);
    assert.ok(result.entities.length>0);
    all.push(...result.entities);inventoryPages++;
    cursor=result.next_cursor;
    if(cursor!==null){assert.ok(!seenCursors.has(cursor));seenCursors.add(cursor);}
    assert.ok(inventoryPages<=57);
  }while(cursor!==null);
  const expectedIds=[...folders.map(row=>row.id),...notes.map(row=>row.id),appletId,...groups.flatMap(g=>[...g.cards.map(c=>c.before.id),g.link.id])];
  assert.equal(all.length,57);assert.equal(new Set(all.map(row=>row.id)).size,57);
  assert.deepEqual(all.map(row=>row.id).sort(),expectedIds.sort());
  await save("folder-scale-result",{cards:38,folders:6,links:6,allRecords:57,inventoryPages,groups:sizes,receipts,rootBefore:50,rootAfter:6,sourceStateAndIdsPreserved:true,partialLinkMoveDenied:true,staleDenied:true,nonemptyDeleteDenied:true,exactReplays:true,independentViewerReloads:6,explicitPairRefocusAfterReload:true,chartRendered:true,invalidAppletDenied:true});
  console.log("FOLDER_SCALE_PASS",JSON.stringify({cards:38,folders:6,links:6,viewerReloads:6,chartRendered:true}));
}
