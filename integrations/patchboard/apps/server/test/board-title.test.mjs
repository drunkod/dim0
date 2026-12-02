import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {installGrantAdmissionLedger,admitVerifiedMcpGrant} from "../src/account-adapters/grant-admission.ts";
import {beginProtectedMcpWriteLease,reconcileTerminatedCanvasWriteLease} from "../src/account-adapters/grant-write-drain.ts";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { BoardTitleConflict, boardTitleOperationIdentity, readBoardTitle, renameBoardTitle } from "../src/board-title.ts";
import { CanvasInvalid, CanvasPermissionDenied } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;

test("board title CAS, role checks, receipts, and default origin on real Jazz sqlite", async () => {
  const path = await mkdtemp(join(tmpdir(), "patchboard-board-title-"));
  const open = () => createJazz({ app, permissions: privatePermissions, store: sqlite({ path }), authenticate: () => null }).ready();
  let server = await open();
  const owner = randomUUID(), editor = randomUUID(), viewer = randomUUID(), foreign = randomUUID();
  const boardId = randomUUID();
  const rename = (actorId, input) => renameBoardTitle(server.db, actorId, { boardId, ...input });
  try {
    await server.db.insert(app.boards, { title: "Untitled board", ownerId: owner }, { id: boardId }).wait({ tier: "global" });
    await server.db.insert(app.boardMembers, { boardId, userId: editor, role: "editor" }).wait({ tier: "global" });
    await server.db.insert(app.boardMembers, { boardId, userId: viewer, role: "viewer" }).wait({ tier: "global" });

    await test("old rows read as user titled and manual rename increments version", async () => {
      assert.deepEqual(await readBoardTitle(server.db, boardId, owner), {
        board_id: boardId, title: "Untitled board", version: 1, origin: "user",
      });
      const renamed = await rename(owner, { title: "Project plan", expectedVersion: 1, requestId: "manual-1", origin: "user" });
      assert.equal(renamed.version, 2);
      assert.equal(renamed.origin, "user");
      assert.equal(renamed.changed, true);
    });

    await test("editor may rename while viewer and foreign actor are denied", async () => {
      const renamed = await rename(editor, { title: "Editor title", expectedVersion: 2, requestId: "editor-1", origin: "user" });
      assert.equal(renamed.version, 3);
      await assert.rejects(() => rename(viewer, { title: "No", expectedVersion: 3, requestId: "viewer-1", origin: "user" }), CanvasPermissionDenied);
      await assert.rejects(() => rename(foreign, { title: "No", expectedVersion: 3, requestId: "foreign-1", origin: "user" }), CanvasPermissionDenied);
    });

    await test("invalid input, request reuse, stale receipts, and CAS races reject", async () => {
      await assert.rejects(() => rename(owner, { title: " ", expectedVersion: 3, requestId: "bad", origin: "user" }), CanvasInvalid);
      const stable = { title: "Editor title", expectedVersion: 2, requestId: "editor-1", origin: "user" };
      assert.equal((await rename(editor, stable)).version, 3);
      await assert.rejects(() => rename(editor, { ...stable, title: "Changed request" }), BoardTitleConflict);
      await assert.rejects(() => rename(owner, { title: "Stale", expectedVersion: 2, requestId: "stale-1", origin: "user" }), BoardTitleConflict);
      const race = await Promise.allSettled([
        rename(owner, { title: "Race A", expectedVersion: 3, requestId: "race-a", origin: "user" }),
        rename(owner, { title: "Race B", expectedVersion: 3, requestId: "race-b", origin: "user" }),
      ]);
      assert.equal(race.filter(result => result.status === "fulfilled").length, 1);
    });

    await test("recover title write only with a fenced worker and exact committed receipt", async()=>{
      const sql=new DatabaseSync(":memory:");
      try{
        sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
        installGrantAdmissionLedger(sql);
        const grant={id:randomUUID(),userId:owner,clientId:"title-test",boardId};
        sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms) VALUES(?,?,?,?,?)").run(grant.id,grant.userId,grant.clientId,grant.boardId,Date.now());
        const admission=admitVerifiedMcpGrant(sql,grant,new Set(["board:read","board:write"]));
        const input={boardId,title:"Receipt-proved title",expectedVersion:(await readBoardTitle(server.db,boardId,owner)).version,requestId:randomUUID(),origin:"user"};
        const lease=beginProtectedMcpWriteLease(sql,admission,grant,{tool:"rename_board_title",identity:boardTitleOperationIdentity(owner,input)});
        assert.ok(lease);
        assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,server.db,lease.id,{workerTerminated:false}),{status:"WORKER_MAY_STILL_COMMIT",settled:false});
        assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,server.db,lease.id,{workerTerminated:true}),{status:"NO_RECEIPT",settled:false});
        await renameBoardTitle(server.db,owner,input);
        assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,server.db,lease.id,{workerTerminated:true}),{status:"PROVED_COMMITTED",settled:true});
      }finally{sql.close()}
    });

    await test("auto title applies only to default title and cannot overwrite a manual title", async () => {
      const freshId = randomUUID();
      await server.db.insert(app.boards, { title: "Untitled board", ownerId: owner, titleOrigin:"default" }, { id: freshId }).wait({ tier: "global" });
      const auto = await renameBoardTitle(server.db, owner, {
        boardId: freshId, title: "Research notes", expectedVersion: 1, requestId: "auto-1", origin: "auto",
      });
      assert.equal(auto.origin, "auto");
      assert.equal(auto.version, 2);
      const pendingId=randomUUID();
      await server.db.insert(app.boards,{title:"Untitled board",ownerId:owner,titleOrigin:"default"},{id:pendingId}).wait({tier:"global"});
      const observed=await readBoardTitle(server.db,pendingId,owner);
      const manual=await renameBoardTitle(server.db,owner,{boardId:pendingId,title:"Manual title",expectedVersion:observed.version,requestId:"manual-pending",origin:"user"});
      await assert.rejects(()=>renameBoardTitle(server.db,owner,{boardId:pendingId,title:"Generated",expectedVersion:observed.version,requestId:"auto-late",origin:"auto"}),e=>e instanceof BoardTitleConflict&&e.code==="STALE_STATE");
      assert.deepEqual(await readBoardTitle(server.db,pendingId,owner),{board_id:pendingId,title:"Manual title",version:manual.version,origin:"user"});
      await server.close();server=await open();
      assert.equal((await readBoardTitle(server.db,pendingId,owner)).title,"Manual title");

      await assert.rejects(() => renameBoardTitle(server.db, owner, {
        boardId: freshId, title: "Other", expectedVersion: 2, requestId: "auto-2", origin: "auto",
      }), BoardTitleConflict);
    });
  } finally {
    await server.close();
    await rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
