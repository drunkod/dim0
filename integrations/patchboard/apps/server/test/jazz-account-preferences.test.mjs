import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type:"json" };
import {
  readJazzAccountPreferences,updateJazzAccountPreferences,listJazzAccountActivity,
  importJazzAccountPreferenceSnapshot,
} from "../src/account-adapters/jazz-profile-preferences.ts";
import { ProfileConflict } from "../src/account-adapters/profile-preferences.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const path=await mkdtemp(join(tmpdir(),"patchboard-jazz-account-preferences-"));
const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
let server=await open();
const account=randomUUID(),other=randomUUID();
try{
  await test("default reads do not create Jazz preference rows",async()=>{
    assert.deepEqual(await readJazzAccountPreferences(server.db,account),{locale:"en",version:0});
    assert.equal((await server.db.all(app.accountPreferences)).length,0);
  });
  await test("update replay writes one receipt and one activity",async()=>{
    const command={locale:"nl-NL",expectedVersion:0,requestId:"prefs-1"};
    assert.deepEqual(await updateJazzAccountPreferences(server.db,account,command,100),
      {locale:"nl-NL",version:1,changed:true});
    assert.deepEqual(await updateJazzAccountPreferences(server.db,account,command,101),
      {locale:"nl-NL",version:1,changed:true});
    assert.equal((await server.db.all(app.accountPreferenceReceipts.where({accountId:account}))).length,1);
    assert.equal((await server.db.all(app.accountPreferenceActivity.where({accountId:account}))).length,1);
  });
  await test("racing writes admit one and stale or changed receipts conflict",async()=>{
    const race=await Promise.allSettled([
      updateJazzAccountPreferences(server.db,account,{locale:"de",expectedVersion:1,requestId:"race-a"},200),
      updateJazzAccountPreferences(server.db,account,{locale:"fr",expectedVersion:1,requestId:"race-b"},200),
    ]);
    assert.equal(race.filter(x=>x.status==="fulfilled").length,1);
    await assert.rejects(()=>updateJazzAccountPreferences(server.db,account,
      {locale:"it",expectedVersion:0,requestId:"prefs-1"}),e=>e instanceof ProfileConflict&&e.code==="REQUEST_ID_CONFLICT");
    await assert.rejects(()=>updateJazzAccountPreferences(server.db,account,
      {locale:"nl-NL",expectedVersion:0,requestId:"prefs-1"}),e=>e instanceof ProfileConflict&&e.code==="RECEIPT_STALE");
  });
  await test("account reads and activity stay scoped and survive restart",async()=>{
    assert.deepEqual(await readJazzAccountPreferences(server.db,other),{locale:"en",version:0});
    const events=await listJazzAccountActivity(server.db,account);
    assert.equal(events.events.length,2);
    assert.ok(events.events.every(e=>e.detail&&typeof e.detail==="object"));
    await server.close();server=await open();
    assert.equal((await readJazzAccountPreferences(server.db,account)).version,2);
    await assert.rejects(()=>updateJazzAccountPreferences(server.db,account,
      {locale:"nl-NL",expectedVersion:0,requestId:"prefs-1"}),e=>e instanceof ProfileConflict&&e.code==="RECEIPT_STALE");
    const current=await readJazzAccountPreferences(server.db,account);
    const latest=(await server.db.all(app.accountPreferenceReceipts.where({accountId:account}))).find(r=>r.version===current.version);
    assert.ok(latest);
    assert.deepEqual(await updateJazzAccountPreferences(server.db,account,
      {locale:current.locale,expectedVersion:1,requestId:latest.requestId}),{...current,changed:true});
    assert.equal((await listJazzAccountActivity(server.db,account)).events.length,2);

  });
  await test("isolated compatibility import preserves exact receipt and refuses repeat",async()=>{
    const target=randomUUID();
    const snapshot={preferences:{locale:"fr",version:1},updatedAtEpochMs:900,
      receipts:[{requestId:"legacy-1",fingerprint:"a".repeat(64),version:1,locale:"fr",changed:true}],
      activity:[{requestId:"legacy-1",at:900,detail:{from:"en",to:"fr",version:1}}]};
    await importJazzAccountPreferenceSnapshot(server.db,target,snapshot);
    assert.deepEqual(await readJazzAccountPreferences(server.db,target),snapshot.preferences);
    assert.deepEqual((await listJazzAccountActivity(server.db,target)).events,
      [{type:"account.locale.changed",at:900,detail:snapshot.activity[0].detail}]);
    await assert.rejects(()=>importJazzAccountPreferenceSnapshot(server.db,target,snapshot),/PROFILE_IMPORT_ALREADY_INITIALIZED/);
  });
}finally{
  await server.close();await rm(path,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
