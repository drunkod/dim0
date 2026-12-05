import assert from "node:assert/strict";
import {mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {join,basename} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {nestedFixture} from "./wave74-nested-fixture.mjs";
import {restoreTurn} from "./wave74-restore-turn.mjs";
import {openNestedReader} from "./wave94-nested-reader.mjs";
import {restoreAcrossMcp} from "./wave101-cross-adapter-reader.mjs";

export async function crossAdapterRestoreProof({owner,viewer,board,origin,api,authorize,connect,success,save,root}){
  assert.ok(basename(root).startsWith(".dim0-persistent-catalog-rehearsal-"));
  const page=owner.page,opt={timeout:30000},url=origin+"/boards/"+board;
  const observer=await openNestedReader({owner,viewer,board,origin,api,authorize,connect,success});
  const ownerGrant=await authorize(owner,board,"board:read board:write","Wave101 same-account restoration writer");
  const writer=await connect(ownerGrant);
  const gates=join(root,"wave101-restore-evidence");
  await mkdir(gates,{mode:0o700});
  let gatePath;
  try{
    const fixture=await nestedFixture({page,board,api,suffix:"positive",observer});
    const command={board_id:board,...fixture.command};
    const gate={boardId:board,actorId:owner.identity.accountId,entityId:fixture.childId,expectedVersion:2,requestId:command.request_id};
    gatePath=join(gates,fixture.childId+".gate.json");
    await writeFile(gatePath,JSON.stringify(gate),{flag:"wx",mode:0o600});
    const capture=async kind=>JSON.parse(await readFile(join(gates,fixture.childId+"."+kind+".json"),"utf8"));
    await navigateStyled(page,url);
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    const model=page.getByLabel("Model ID",{exact:true}),key=page.getByLabel("Provider API key");
    await expect(model).toBeEnabled(opt);await model.fill("fixture-model");await key.fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
    await restoreTurn({page,board,command:fixture.command,decision:"deny",label:"denied"});
    assert.equal(await fixture.get(fixture.childId),null);
    assert.deepEqual(await fixture.get(fixture.parentId),fixture.parent);assert.deepEqual(await fixture.get(fixture.siblingId),fixture.sibling);
    const {result,restorePosts}=await restoreTurn({page,board,command:fixture.command,decision:"allow",label:"allowed",expectedStatus:200});
    assert.equal(restorePosts,1);assert.equal(result.replayed,false);
    assert.deepEqual(result.entity,{...fixture.original,version:3,payload:{...fixture.original.payload,version:3}});
    assert.equal(result.entity.updatedBy,owner.identity.accountId);
    const native=await capture("native");
    assert.deepEqual(native.gate,gate);assert.deepEqual(native.result,result);
    const snapshot=await fixture.inventory();
    const replay=await restoreAcrossMcp({writer,viewer,fixture,command,result,native,gate,capture,success});
    assert.deepEqual(await fixture.inventory(),snapshot);
    await navigateStyled(page,url+"?root_id="+fixture.childId);
    await expect(page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText("Wave74 child positive",opt);
    await page.reload({waitUntil:"load"});
    await expect(page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText("Wave74 child positive",opt);
    const independent=await observer.restored(fixture,result);
    await save("diagnostics/wave101-cross-adapter-restore-result",{boardId:board,parentId:fixture.parentId,childId:fixture.childId,command,
      nativeResult:result,mcpResult:replay.result,revisionInventoryUnchanged:true,receiptInventoryUnchanged:true,
      revisionCounts:replay.revisionCounts,sameActor:true,exactReplay:true,declineNoWrite:true,ownerBreadcrumbAfterReload:true,scriptedProvider:true,...independent});
    console.log("WAVE101_CROSS_ADAPTER_RESTORE_PASS",JSON.stringify({version:3,sameActor:true,exactReplay:true,revisionInventoryUnchanged:true}));
  }finally{if(gatePath)await rm(gatePath,{force:true});await writer.close().catch(()=>{});await observer.close().catch(()=>{})}
}
