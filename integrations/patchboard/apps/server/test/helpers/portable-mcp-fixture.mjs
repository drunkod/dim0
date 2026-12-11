/** Manual #268 OAuth test fixture: operates on a copied synthetic store only. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {join,resolve,basename} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {checkAccess,CanvasPermissionDenied} from "../../src/canvas-entity-service.ts";
process.env.JAZZ_APP_DIR=new URL("../../../../packages/jazz-schema",import.meta.url).pathname;
let raw="";for await(const chunk of process.stdin)raw+=chunk;
const cfg=JSON.parse(raw);
assert.ok(basename(resolve(cfg.root)).startsWith("dim0-268-mcp-read-"));
assert.equal(cfg.store,join(cfg.root,"store"));
const server=await createJazz({app,permissions,store:sqlite({path:join(cfg.store,"jazz")}),authenticate:()=>null}).ready();
const db=server.db,board=cfg.board;
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
try{
 const original=await db.one(app.boards.where({id:board}));
 assert.ok(original&&original.visibility==="private"&&original.ownerId!==cfg.viewer);
 const member=await db.one(app.boardMembers.where({boardId:board,userId:cfg.viewer}));
 if(process.argv[2]==="admit"){
  assert.ok(!member);
  await db.insert(app.boardMembers,{boardId:board,userId:cfg.viewer,role:"viewer"}).wait({tier:"global",timeoutMs:10000});
  await checkAccess(db,board,cfg.viewer,false);
  await assert.rejects(()=>checkAccess(db,board,cfg.viewer,true),CanvasPermissionDenied);
 }else if(process.argv[2]==="revoke"){
  assert.equal(member?.role,"viewer");
  const tx=await db.serializableTransaction(async tx=>{tx.delete(app.boardMembers,member.id);});
  await tx.wait({timeoutMs:10000});
  await assert.rejects(()=>checkAccess(db,board,cfg.viewer,false),CanvasPermissionDenied);
 }else if(process.argv[2]!=="inspect")throw Error("unexpected fixture phase");
 const runs=await db.all(app.portableAnalyzerRuns.where({boardId:board}));
 const artifacts=await db.all(app.portableAnalyzerArtifacts.where({boardId:board}));
 const chunks=await db.all(app.portableAnalyzerChunks.where({boardId:board}));
 const canvas=await db.all(app.canvasEntities.where({boardId:board}));
 assert.equal(runs.length,2);assert.equal(artifacts.length,6);assert.ok(chunks.length>=6);
 const sorted=xs=>xs.sort((a,b)=>a.id.localeCompare(b.id));
 console.log("MCP_READ_SNAPSHOT "+JSON.stringify({runs:runs.length,artifacts:artifacts.length,chunks:chunks.length,
  canonicalDigest:hash([sorted(runs),sorted(artifacts),sorted(chunks)]),canvasDigest:hash(sorted(canvas))}));
}finally{await server.close();}
