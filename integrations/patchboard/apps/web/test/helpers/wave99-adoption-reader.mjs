import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";

export async function readMovedBodyAdoption({a,owner,viewer,id,origin,api,authorize,connect,success,rows,folderIds,finalParents,bodies,checkLayer,canonical,deniedBeforeJoin,privacy,evidence,opt}){
  let mcp;
  try{
      await deniedBeforeJoin("final-replayed");
      const issued=await api(a,"invite",{board_id:id,role:"viewer"});
      assert.equal(issued.status,201);
      const token=new URL(issued.body.invite_url).searchParams.get("invite");
      assert.ok(token);
      const joined=await api(viewer.page,"join",{board_id:id,token});
      assert.equal(joined.status,200);
      const sortRows=items=>[...items].sort((x,y)=>x.id.localeCompare(y.id));
      const readViewer=async()=>{
        const response=await api(viewer.page,"canvas?board_id="+id);
        assert.equal(response.status,200);
        assert.equal(response.body.role,"viewer");
        assert.deepEqual(sortRows(response.body.entities),sortRows(rows));
      };
      await readViewer();
      mcp=await connect(await authorize(viewer,id,"board:read","Wave99 independent moved-body Viewer"));
      const tools=(await mcp.listTools()).tools.map(tool=>tool.name);
      assert.ok(tools.includes("list_canvas_entities")&&tools.includes("get_canvas_entity"));
      assert.ok(!tools.includes("move_canvas_entities")&&!tools.includes("call-api-write"));
      const readMcp=async()=>{
        const inventory=success(await mcp.callTool({name:"list_canvas_entities",arguments:{board_id:id,limit:500}}));
        assert.equal(inventory.board_id,id);
        assert.equal(inventory.next_offset,null);
        assert.deepEqual(sortRows(inventory.entities),sortRows(rows));
        for(const row of rows){
          const entity=success(await mcp.callTool({name:"get_canvas_entity",arguments:{board_id:id,entity_id:row.id}}));
          assert.deepEqual(entity,row);
        }
      };
      await readMcp();
      for(let i=0;i<folderIds.length;i++){
        await checkLayer(viewer.page,origin+"/boards/"+id,folderIds[i],finalParents);
        await viewer.page.screenshot({path:join(evidence,"wave99-independent-viewer-"+i+".png"),animations:"disabled"});
        await viewer.page.reload({waitUntil:"load"});
        for(let j=0;j<bodies.length;j++){
          const locator=viewer.page.getByText(bodies[j],{exact:true});
          if(finalParents[j]===folderIds[i])await expect(locator).toBeVisible(opt);
          else await expect(locator).toHaveCount(0,opt);
        }
      }
      await readViewer();
      await readMcp();
      assert.deepEqual(sortRows(await canonical(a)),sortRows(rows));
      return {independentViewer:true,independentViewerReload:true,independentMcp:true,viewerRole:"viewer",readOnlyGrant:true,privacy,verifiedEntityIds:sortRows(rows).map(row=>row.id),ownerAccountId:owner.identity.accountId,viewerAccountId:viewer.identity.accountId};
  }finally{await mcp?.close().catch(()=>{})}
}
