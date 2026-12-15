import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {spawnSync} from "node:child_process";
import {closeSync,linkSync,mkdirSync,mkdtempSync,openSync,readFileSync,readdirSync,realpathSync,rmSync,symlinkSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createCanvasEntity} from "../src/canvas-entity-service.ts";

const server=fileURLToPath(new URL("../",import.meta.url));
process.env.JAZZ_APP_DIR=fileURLToPath(new URL("../../../packages/jazz-schema",import.meta.url));
const fixture=new URL("../../../../../backend/test/unit/fixtures/legacy-note-revisions.manifest.json",import.meta.url);
const badHash="0".repeat(64);

/** Exercise the operator entry point in a new process; there is no ambient target. */
function invoke(args,env={}){
  const child=spawnSync(process.execPath,["--import","tsx","src/historical-note-revision-cli.ts",...args],{
    cwd:server,encoding:"utf8",timeout:60_000,env:{...process.env,SASHAI_LEGACY_MIGRATION_OFFLINE:"1",...env},
  });
  assert.ifError(child.error);
  assert.doesNotMatch(child.stdout+child.stderr,/private-test|First note|Second note|legacy-writer|snapshotJson/);
  return child;
}

/** All refusal diagnostics must be constant, not an assertion stack or raw JSON. */
function refused(args,code,env){
  const {status,stdout,stderr}=invoke(args,env);
  assert.equal(status,1);
  assert.equal(stdout,"");
  assert.equal(stderr.trim(),code);
}

test("no defaults; malformed or unacknowledged calls do not echo private arguments",()=>{
  refused([],"INVALID_ARGUMENTS");
  const args=["dry-run","/private-test","/manifest","/approval",badHash,badHash];
  refused(args,"OFFLINE_ACK_REQUIRED",{SASHAI_LEGACY_MIGRATION_OFFLINE:""});
  refused([...args,badHash],"INVALID_ARGUMENTS");
  refused(["apply",...args.slice(1)],"INVALID_ARGUMENTS");
  refused(["rollback",...args.slice(1),"invalid"],"INVALID_ARGUMENTS");
});

test("stopped-copy rehearsal: lsof, read-only dry-run, hash-bound apply, replay and rollback",async t=>{
  const {historicalRevisionHash:hash}=await import("../src/historical-note-revision-plan.ts");
  const root=mkdtempSync(join(realpathSync(tmpdir()),"private-test-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const store=join(root,"copy"),source=join(root,"manifest.json"),approval=join(root,"approval.json");
  const manifest=JSON.parse(readFileSync(fixture,"utf8"));
  const {graphId:boardId,noteId,revisions}=manifest;
  const actorId=randomUUID(),editor=randomUUID();
  const review={actorId,boardId,noteId,expectedVersion:1,
    authors:{[revisions[0].userUid]:actorId,[revisions[1].userUid]:editor},
    previousWriters:{[revisions[0].id]:editor,[revisions[1].id]:actorId}};
  writeFileSync(source,JSON.stringify(manifest),{mode:0o400});
  writeFileSync(approval,JSON.stringify(review));
  const open=()=>createJazz({app,permissions,store:sqlite({path:store}),authenticate:()=>null}).ready();
  const jazz=await open();
  const payload={id:noteId,graphUid:boardId,type:"note",version:1,content:{markdown:"Latest"},
    style:{type:"text"},properties:{nodePosition:{type:"position",position:{x:50,y:50}},
      nodeSize:{type:"size",size:{width:270,height:150}}}};
  try{
    await jazz.db.insert(app.boards,{title:"Rehearsal",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await jazz.db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
    await createCanvasEntity(jazz.db,{boardId,actorId,kind:"node",payload});
  }finally{await jazz.close();}
  const common=[store,source,approval,hash(manifest),hash(payload)];
  const dry=["dry-run",...common];
  const inventory=()=>readdirSync(store,{recursive:true,withFileTypes:true}).filter(item=>item.isFile())
    .map(item=>[item.name,createHash("sha256").update(readFileSync(join(item.parentPath,item.name))).digest("hex")]).sort();
  const initial=inventory();
  const missing=join(root,"missing");
  mkdirSync(missing);
  refused(["dry-run",missing,...common.slice(1)],"INVALID_COPY");
  assert.deepEqual(readdirSync(missing),[]);
  symlinkSync(store,join(root,"alias"));
  refused(["dry-run",join(root,"alias"),...common.slice(1)],"INVALID_COPY");
  linkSync(join(store,"jazz.sqlite"),join(missing,"jazz.sqlite"));
  refused(dry,"INVALID_COPY");
  rmSync(join(missing,"jazz.sqlite"));
  symlinkSync(source,join(root,"manifest-alias"));
  refused(["dry-run",store,join(root,"manifest-alias"),...common.slice(2)],"INVALID_INPUT");
  refused([...dry.slice(0,-2),badHash,hash(payload)],"SOURCE_MISMATCH");
  writeFileSync(approval,'{"actorId":"private-test","actorId":"bad"}');
  refused(dry,"INVALID_INPUT");
  writeFileSync(approval,JSON.stringify(review));
  const fd=openSync(join(store,"jazz.sqlite"),"r+");
  try{refused(dry,"COPY_NOT_STOPPED");}finally{closeSync(fd);}
  refused(dry,"COPY_NOT_STOPPED",{PATH:missing});
  const run=(args,status)=>{
    const child=invoke(args);
    assert.equal(child.status,0,child.stderr);
    assert.equal(child.stderr,"");
    const result=JSON.parse(child.stdout);
    assert.deepEqual(Object.keys(result).sort(),["mode","planHash","sourceHash","status","targetHash"]);
    assert.equal(result.mode,args[0]);
    assert.equal(result.sourceHash,hash(manifest));
    assert.equal(result.targetHash,hash(payload));
    assert.equal(result.status,status);
    assert.match(result.planHash,/^[a-f0-9]{64}$/);
    return result.planHash;
  };
  const reviewed=run(dry,"ready");
  assert.deepEqual(inventory(),initial,"not even SQLite metadata changes during dry run");
  refused(["apply",...common,badHash],"IMPORT_REFUSED");
  refused(["apply",...common.slice(0,-1),badHash,reviewed],"IMPORT_REFUSED");
  writeFileSync(approval,JSON.stringify({...review,actorId:editor}));
  refused(["apply",...common,reviewed],"IMPORT_REFUSED");
  writeFileSync(approval,JSON.stringify(review));
  const apply=["apply",...common,reviewed];
  assert.equal(run(apply,"applied"),reviewed);
  assert.equal(run(apply,"replayed"),reviewed);
  refused(["rollback",...common,badHash],"IMPORT_REFUSED");
  assert.equal(run(["rollback",...common,reviewed],"rolled_back"),reviewed);
  assert.equal(readFileSync(source,"utf8"),JSON.stringify(manifest));
  assert.equal(readFileSync(approval,"utf8"),JSON.stringify(review));
});
