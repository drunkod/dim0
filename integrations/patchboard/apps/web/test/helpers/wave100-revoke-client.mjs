import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {join,basename} from "node:path";
import {expect} from "@playwright/test";

const opt={timeout:6000};
// This exact read-only SQL probe inspects only the disposable fixture's
// selected grant, never tokens or unrelated account data. All mutations
// use the real authenticated Settings and MCP routes.
export async function revokeClient({owner,editor,board,api,authorize,connect,success,root}){
  assert.ok(basename(root).startsWith(".dim0-persistent-catalog-rehearsal-"));
  assert.notEqual(owner.identity.accountId,editor.identity.accountId);
  const invitation=await api(owner.page,"invite",{board_id:board,role:"editor"});assert.equal(invitation.status,201);
  const token=new URL(invitation.body.invite_url).searchParams.get("invite");assert.ok(token);
  const joined=await api(editor.page,"join",{board_id:board,token});assert.equal(joined.status,200);
  assert.equal((await api(editor.page,"canvas?board_id="+board)).body.role,"member");
  const grant=await authorize(editor,board,"board:read board:write","Wave100 drain Editor");
  const client=await connect(grant);
  const row=editor.page.getByRole("listitem").filter({hasText:"Client "+grant.clientId});
  const disconnect=row.getByRole("button",{name:"Disconnect",exact:true});
  await expect(disconnect).toBeEnabled({timeout:30000});
  const sqlPath=join(root,"auth","better-auth.sqlite");
  const state=()=>{
    const sql=new DatabaseSync(sqlPath,{readOnly:true});
    try{
      const g=sql.prepare("SELECT grant_version,revoked_at_ms FROM patchboard_oauth_grant WHERE id=? AND user_id=? AND client_id=? AND board_id=?").get(grant.grant.id,editor.identity.id,grant.clientId,board);
      assert.ok(g);
      const leases=sql.prepare("SELECT COUNT(*) AS n FROM patchboard_mcp_write_lease WHERE grant_id=?").get(grant.grant.id).n;
      const pending=sql.prepare("SELECT COUNT(*) AS n FROM patchboard_grant_disconnect_pending WHERE grant_id=?").get(grant.grant.id).n;
      const receipts=sql.prepare("SELECT COUNT(*) AS n FROM patchboard_grant_revoke_receipt WHERE grant_id=?").get(grant.grant.id).n;
      return {version:g.grant_version,revoked:g.revoked_at_ms!==null,leases,pending,receipts};
    }finally{sql.close()}
  };
  assert.deepEqual(state(),{version:1,revoked:false,leases:0,pending:0,receipts:0});
  const gates=join(root,"wave99-activity-gates");await mkdir(gates,{mode:0o700});
  const template=JSON.parse(await readFile(new URL("../../../../packages/jazz-schema/canvas-note-templates.json",import.meta.url),"utf8")).sheet;
  const id=randomUUID(),payload={...structuredClone(template),id,graphUid:board,createdAt:new Date().toISOString(),
    roughSeed:Array.from(id).reduce((hash,c)=>(hash*31+c.charCodeAt(0))>>>0,0),
    label:{markdown:"Wave100 committed before disconnect"},content:{markdown:"Wave100 durable held write"},
    properties:{...template.properties,nodePosition:{type:"position",position:{x:0,y:0}}}};
  const gate={id:randomUUID(),boardId:board,entityId:id,version:1,accountId:editor.identity.accountId};
  const path=join(gates,id+".gate.json"),ready=join(gates,gate.id+".ready"),release=join(gates,gate.id+".release");
  let call,revoking,released=false,settled=false,command,committed;
  const stages=[];
  const begin=async read=>{
    await writeFile(path,JSON.stringify(gate),{flag:"wx",mode:0o600});
    call=client.callTool({name:"create_canvas_entity",arguments:{board_id:board,kind:"node",payload}});
    void call.catch(()=>{});
    await expect.poll(async()=>{try{return JSON.parse(await readFile(ready,"utf8"))}catch{return null}},opt).toEqual(gate);
    committed=await read(id);assert.equal(committed.version,1);assert.equal(committed.updatedBy,editor.identity.accountId);assert.deepEqual(committed.payload,payload);
    const admitted=state();assert.deepEqual(admitted,{version:1,revoked:false,leases:1,pending:0,receipts:0});
    stages.push({stage:"admitted-and-committed-ack-held",...admitted});
    return committed;
  };
  const startDisconnect=async()=>{
    editor.page.once("dialog",dialog=>dialog.accept());
    revoking=editor.page.waitForResponse(r=>r.url().endsWith("/account/connected-apps/revoke")&&r.request().method()==="POST");
    void revoking.then(()=>{settled=true},()=>{settled=true});
    const sent=editor.page.waitForRequest(r=>r.url().endsWith("/account/connected-apps/revoke")&&r.method()==="POST");void sent.catch(()=>{});
    await disconnect.click();
    command=(await sent).postDataJSON();
    assert.deepEqual(command,{grant_id:grant.grant.id,client_id:grant.clientId,expected_version:1,request_id:command.request_id});
    assert.ok(command.request_id);
    await expect.poll(state,opt).toEqual({version:1,revoked:false,leases:1,pending:1,receipts:0});
    assert.equal(settled,false);
    await expect(row.getByRole("button",{name:"Disconnected",exact:true})).toHaveCount(0);
    const listing=await api(editor.page,"account/connected-apps");assert.equal(listing.status,200);
    const current=listing.body.grants.find(g=>g.id===grant.grant.id);assert.ok(current);
    assert.equal(current.revokedAtMs,null);assert.deepEqual(current.pendingDisconnect,{requestId:command.request_id,expectedVersion:1});
    stages.push({stage:"disconnect-pending",...state()});
  };
  const releaseAndSettle=async read=>{
    assert.equal(released,false);assert.equal(settled,false);
    assert.deepEqual(state(),{version:1,revoked:false,leases:1,pending:1,receipts:0});
    stages.push({stage:"release-held-ack",...state()});
    released=true;await writeFile(release,"",{flag:"wx",mode:0o600});
    const [reply,response]=await Promise.all([call,revoking]);
    assert.deepEqual(success(reply),{id,board_id:board,version:1});
    assert.equal(response.status(),200);
    const receipt=await response.json();assert.equal(receipt.grant_id,grant.grant.id);assert.equal(receipt.version,2);assert.ok(Number.isFinite(receipt.revoked_at_ms));
    await expect(row.getByRole("button",{name:"Disconnected",exact:true})).toBeDisabled({timeout:30000});
    const final=state();assert.deepEqual(final,{version:2,revoked:true,leases:0,pending:0,receipts:1});
    stages.push({stage:"confirmed-revoked-after-settlement",...final});
    assert.deepEqual(await read(id),committed);
    return {committed,disconnectStatus:response.status(),grantVersion:receipt.version,stages};
  };
  const close=async()=>{
    if(call&&!released){released=true;await writeFile(release,"",{flag:"wx",mode:0o600}).catch(()=>{})}
    await Promise.allSettled([call,revoking].filter(Boolean));
    await client.close().catch(()=>{});
    for(const file of [path,ready,release])await rm(file,{force:true});
  };
  return {grant,id,payload,state,begin,startDisconnect,releaseAndSettle,close};
}
