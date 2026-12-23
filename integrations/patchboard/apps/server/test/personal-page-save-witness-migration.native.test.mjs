/** Real persisted c436b9696000 -> cbd6196f1795 migration in a disposable SQLite
 * store. The precise preimage is taken from the accepted Git commit, not a
 * hand-edited copy of the current generated schema. No remote or real data. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };

const base = "06f232a77de37fcec7ed543483aa4dcfdde04c92";
const schemaPath = "integrations/patchboard/packages/jazz-schema";
const currentSchemaDir = fileURLToPath(new URL("../../../packages/jazz-schema/", import.meta.url));
test("migrate exact persisted Page settings and receipts, create no synthetic attempts, preserve explicit new witness after restart", { timeout: 60000 }, async () => {
  const temp = await mkdtemp(join(tmpdir(), "dim0-page-witness-upgrade-"));
  const oldDir = join(temp, schemaPath), store = join(temp, "jazz");
  const boardId=randomUUID(), ownerId=randomUUID(), accountId=randomUUID(), epoch=randomUUID(), life=randomUUID();
  const configId=randomUUID(), lifetimeRow=randomUUID(), settingsId=randomUUID(), receiptId=randomUUID(), attemptId=randomUUID();
  const binding={accountId,boardId,pageId:configId,membershipEpoch:epoch,lifetimeId:life};
  const settings={...binding,version:4,hideOptionalDescription:true,meetingPlace:"normal"};
  const receipt={...binding,requestId:"prior-business-save",version:4,changed:true,fingerprint:"prior-fixture-fingerprint"};
  const lifetime={boardId,configEntityId:configId,lifetimeId:life,active:true};
  const attempt={...binding,admissionId:attemptId,grantId:"fixture-grant",subjectId:"fixture-subject",clientId:"fixture-client",
    resource:"fixture-resource",authorityStoreId:"fixture-authority-store",requestId:"new-fixture-attempt",fingerprint:"fixture-fingerprint",
    grantVersion:1,expectedVersion:4,version:4,openedAtMs:Date.now(),changed:false,businessReplay:false};
  const before=process.env.JAZZ_APP_DIR;
  let server;
  try {
    const gitRoot=execFileSync("git",["rev-parse","--show-toplevel"],{cwd:currentSchemaDir,encoding:"utf8"}).trim();
    const bytes=execFileSync("git",["archive",base,schemaPath],{cwd:gitRoot,maxBuffer:40*1024*1024});
    execFileSync("tar",["-x","-C",temp],{input:bytes});
    await symlink(join(currentSchemaDir,"node_modules"),join(oldDir,"node_modules"),"dir");
    const {app:old}=await import(pathToFileURL(join(oldDir,"jazz.generated.ts")).href);
    const {default:oldPermissions}=await import(pathToFileURL(join(oldDir,"private.permissions.json")).href,{with:{type:"json"}});
    assert.equal(Object.hasOwn(old,"pagePersonalSaveAttempts"),false);
    const open=(model,permissions)=>createJazz({app:model,permissions,store:sqlite({path:store}),authenticate:()=>null}).ready();
    process.env.JAZZ_APP_DIR=oldDir;
    server=await open(old,oldPermissions);
    await server.db.insert(old.boards,{title:"Prior fixture board",ownerId,visibility:"private"},{id:boardId}).wait({tier:"global"});
    await server.db.insert(old.boardMembers,{boardId,userId:accountId,role:"viewer"},{id:epoch}).wait({tier:"global"});
    await server.db.insert(old.pageConfigLifetimes,lifetime,{id:lifetimeRow}).wait({tier:"global"});
    await server.db.insert(old.pagePersonalSettings,settings,{id:settingsId}).wait({tier:"global"});
    await server.db.insert(old.pagePersonalReceipts,receipt,{id:receiptId}).wait({tier:"global"});
    await server.close();server=null;
    process.env.JAZZ_APP_DIR=currentSchemaDir;
    async function prove(expectWitness) {
      server=await open(app,privatePermissions);
      const db=server.db;
      const assertFields=(row,expected)=>{assert.ok(row);for(const [key,value] of Object.entries(expected))assert.deepEqual(row[key],value,key)};
      assertFields(await db.one(app.boards.where({id:boardId})),{title:"Prior fixture board",ownerId,visibility:"private"});
      assertFields(await db.one(app.boardMembers.where({id:epoch})),{boardId,userId:accountId,role:"viewer"});
      assertFields(await db.one(app.pageConfigLifetimes.where({id:lifetimeRow})),lifetime);
      assertFields(await db.one(app.pagePersonalSettings.where({id:settingsId})),settings);
      assertFields(await db.one(app.pagePersonalReceipts.where({id:receiptId})),receipt);
      const rows=await db.all(app.pagePersonalSaveAttempts);
      if(!expectWitness){
        assert.deepEqual(rows,[],"migration must never invent a witness for an old business receipt");
        await db.insert(app.pagePersonalSaveAttempts,attempt,{id:attemptId}).wait({tier:"global"});
      } else {
        assert.equal(rows.length,1);assert.equal(rows[0].id,attemptId);assertFields(rows[0],attempt);
      }
      await server.close();server=null;
    }
    await prove(false);await prove(true);
    console.log("PAGE_SAVE_WITNESS_MIGRATION_PASS",{prior:"c436b9696000",after:"cbd6196f1795",oldRowsPreserved:true,noInventedAttempt:true,explicitAttemptSurvivesRestart:true});
  } finally {
    await server?.close();
    if(before===undefined)delete process.env.JAZZ_APP_DIR;else process.env.JAZZ_APP_DIR=before;
    await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:250});
  }
});
