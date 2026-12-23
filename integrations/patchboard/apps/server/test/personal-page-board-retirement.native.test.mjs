import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { deletePrivateBoard } from "../src/board-deletion.ts";
import {createJazzPageLifetimeRetirementStore, retirePageLifetimes} from "../src/page-lifetime-retirement.ts";

test("ordinary Board mutation uses an explicitly supplied Jazz lifetime port in the same store", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "dim0-page-board-retirement-"));
  const appDir = process.env.JAZZ_APP_DIR;
  process.env.JAZZ_APP_DIR = fileURLToPath(new URL("../../../packages/jazz-schema/", import.meta.url));
  let jazz;
  t.after(async () => {
    await jazz?.close();
    if (appDir === undefined) delete process.env.JAZZ_APP_DIR;
    else process.env.JAZZ_APP_DIR = appDir;
    await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:250});
  });
  jazz = await createJazz({app,permissions:privatePermissions,store:sqlite({path:root}),authenticate:()=>null}).ready();
  const db = jazz.db;
  const ownerId = randomUUID();
  const port = createJazzPageLifetimeRetirementStore({enabled:true});
  assert.ok(port);
  assert.equal(createJazzPageLifetimeRetirementStore(), undefined);
  assert.equal(createJazzPageLifetimeRetirementStore({enabled:false}), undefined);

  async function board() {
    const id = randomUUID();
    await db.insert(app.boards,{title:"Disposable Page lifecycle",ownerId,visibility:"private"},{id}).wait({tier:"global"});
    return id;
  }
  async function lifetime(boardId,configEntityId = randomUUID(),active = true) {
    const id = randomUUID(), lifetimeId = randomUUID();
    await db.insert(app.pageConfigLifetimes,{boardId,configEntityId,lifetimeId,active},{id}).wait({tier:"global"});
    return {id,lifetimeId,configEntityId};
  }
  const record=async row=>db.one(app.pageConfigLifetimes.where({id:row.id}));
  const deleted=(boardId, supplied, requestId="board-retire")=>deletePrivateBoard(db,{boardId,actorId:ownerId,requestId},0,supplied);

  await t.test("disabled Board deletion preserves legacy state; enabled deletion retires only its Board", async()=>{
    const enabled = await board(), disabled = await board(), keep = await board();
    const [active, alreadyInactive, whenDisabled, otherBoard] = [await lifetime(enabled), await lifetime(enabled,randomUUID(),false), await lifetime(disabled), await lifetime(keep)];
    assert.equal((await deleted(disabled,undefined)).deleted,true);
    assert.equal((await record(whenDisabled)).active,true);
    assert.equal((await deleted(enabled,port)).replayed,false);
    assert.equal(await db.one(app.boards.where({id:enabled})),null);
    assert.equal((await record(active)).active,false);
    assert.equal((await record(active)).lifetimeId,active.lifetimeId);
    assert.equal((await record(alreadyInactive)).active,false);
    assert.equal((await record(otherBoard)).active,true);
    assert.equal((await deleted(enabled,port)).replayed,true);
  });

  await t.test("config scope preserves siblings; inconsistent active set leaves Board and lifetime rows unchanged",async()=>{
    const subject = await board();
    const first = await lifetime(subject), sibling = await lifetime(subject);
    const write = await db.serializableTransaction(tx=>retirePageLifetimes(tx,port,{kind:"config",boardId:subject,configEntityId:first.configEntityId}));
    await write.wait({tier:"global"});
    assert.equal((await record(first)).active,false);
    assert.equal((await record(sibling)).active,true);
    const duplicate = await lifetime(subject,sibling.configEntityId);
    await assert.rejects(deleted(subject,port),/Invalid active Page lifetime set/);
    assert.ok(await db.one(app.boards.where({id:subject})));
    assert.equal((await record(sibling)).active,true);
    assert.equal((await record(duplicate)).active,true);
    assert.equal(await db.one(app.boardDeletionReceipts.where({id:subject})),null);
  });
});
