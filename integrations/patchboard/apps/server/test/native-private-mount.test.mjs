import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { startBoardServer } from "../src/http-server.ts";

test("native private entry preserves invitations and mounts Jazz without a static directory", async () => {
  const root = await mkdtemp(join(tmpdir(), "dim0-native-private-"));
  const origin = "http://127.0.0.1:5178";
  const boardId = randomUUID();
  let server;
  try {
    server = await startBoardServer({
      port: 0, dataPath: join(root, "jazz"), nativePrivateMount: true,
      publicPath: "/patchboard-private", publicOrigin: origin,
      privatePermissions, authenticate: () => null,
    });
    const base = "http://127.0.0.1:" + server.port;
    const token = "A".repeat(43);
    const invite = await fetch(base + "/patchboard-private/?board=" + boardId + "&invite=" + token,
      { redirect: "manual" });
    assert.equal(invite.status, 302);
    assert.equal(invite.headers.get("location"), "/share/join/" + boardId + "#invite=" + token);
    const query = "?client_id=fixture&state=abc%2Bdef&scope=board%3Aread";
    const signin = await fetch(base + "/patchboard-private/index.html" + query, { redirect: "manual" });
    assert.equal(signin.headers.get("location"), "/signin" + query);
    // This is the ordinary signed-out session read an initial native page performs.
    const session = await fetch(base + "/patchboard-private/jazz/apps/fixture/accounts/backend-user",
      { method: "POST", headers: { origin } });
    assert.equal(session.status, 200);
    assert.deepEqual(await session.json(), { user: null });
    await server.jazz.db.insert(app.boards, { title: "Native fixture", ownerId: randomUUID() },
      { id: boardId }).wait({ tier: "global" });
    assert.equal((await server.jazz.db.one(app.boards.where({ id: boardId }))).title, "Native fixture");
  } finally {
    await server?.close();
    await rm(root, { recursive: true, force: true });
  }
});
