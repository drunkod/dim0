import assert from "node:assert/strict";
import {join} from "node:path";
import {createServer} from "node:http";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
const [root,subject,account,board,note,mode]=process.argv.slice(2);
assert.ok(root.includes("dim0-wave72-stream-crash-"));
process.env.JAZZ_APP_DIR=new URL("../../../../packages/jazz-schema",import.meta.url).pathname;
process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
process.env.PATCHBOARD_PRIVATE_ORIGIN="https://wave72-stream-fixture.localhost";
process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED="1";
const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../../src/private-auth/db.ts");
const {handlePrivateCanvasStream}=await import("../../src/private-canvas-stream.ts");
const {nativeAccountWorkerId}=await import("../../src/account-adapters/account-native-work.ts");
const sql=privateAuthDatabase();
assert.equal(sql.prepare("SELECT jazz_account_id FROM patchboard_jazz_identity WHERE auth_user_id=?").get(subject).jazz_account_id,account);
const jazz=await createJazz({app,permissions,store:sqlite({path:join(root,"child-jazz")}),authenticate:()=>null}).ready();
if(mode==="first"){
  await jazz.db.insert(app.boards,{ownerId:account,title:"Disposable child board"},{id:board}).wait({tier:"global"});
  await jazz.db.insert(app.canvasEntities,{boardId:board,kind:"node",payload:{id:note,graphUid:board,type:"note",version:1,style:{type:"rectangle"},label:{markdown:"Child stream fixture"}},version:1,updatedBy:account},{id:note}).wait({tier:"global"});
}
const shutdown=new AbortController();
const http=createServer((req,res)=>{
 if(!handlePrivateCanvasStream(req,res,jazz.db,async s=>{
   assert.equal(s,subject);return account
 },shutdown.signal))res.writeHead(404).end();
});
await new Promise(r=>http.listen(0,"127.0.0.1",r));
process.on("message",async msg=>{
 if(msg.kind!=="stop")return;
 shutdown.abort();http.closeAllConnections();await new Promise(r=>http.close(r));await jazz.close();closePrivateAuthDatabase();process.disconnect();
});
process.send({kind:"ready",port:http.address().port,workerId:nativeAccountWorkerId});
