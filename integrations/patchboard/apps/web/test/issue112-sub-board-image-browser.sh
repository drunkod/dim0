#!/usr/bin/env bash
# DIM0 #112: ordinary sub-board + direct PNG, no connectors, production PWA.
# From a disposable checkout, install dependencies and build webui/dist with
# the Vite flags in issue113-offline-nested-sheet-browser.sh, then from repo root:
# CHROMIUM=/absolute/path/to/chromium bash integrations/patchboard/apps/web/test/issue112-sub-board-image-browser.sh
set -euo pipefail
umask 077
[[ -x "${CHROMIUM:?Set CHROMIUM to the installed Chromium executable}" && -f webui/dist/sw.js ]] || {
  echo "Run from the root of a built PWA checkout with Chromium installed." >&2; exit 2
}
scratch=$(mktemp -d /tmp/dim0-issue112-XXXXXXXX)
trap 'rm -rf -- "$scratch"' EXIT
env -i HOME="$scratch" PATH="$PATH" LANG=C.UTF-8 CHROMIUM="$CHROMIUM" bash -s <<'RUN_FIXTURE'
set -euo pipefail
export CI=1 VITE_DIM0_JAZZ_CANVAS=1 DIM0_JAZZ_PUBLIC_HOST=localhost
export PATCHBOARD_PRIVATE_PORT=21811 PATCHBOARD_PRIVATE_ROOT="$HOME/db" PATCHBOARD_PRIVATE_ORIGIN=http://localhost:21812
export PATCHBOARD_PRIVATE_DEV=1 PATCHBOARD_PRIVATE_DIM0_ONLY=1 BETTER_AUTH_TELEMETRY=0 DO_NOT_TRACK=1
node --input-type=module -e 'import {createServer} from "node:net"; for(const port of [21811,21812]){const s=createServer();s.listen(port,"127.0.0.1",()=>s.close())}'
( cd integrations/patchboard/apps/server; node node_modules/auth/dist/index.mjs migrate --config ./src/private-auth/auth.ts --yes > "$HOME/migration.log" 2>&1 )
( cd integrations/patchboard/apps/server; exec node --import tsx src/private-demo.ts ) > "$HOME/server.log" 2>&1 &
back=$!
( cd webui; exec node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 21812 --strictPort ) > "$HOME/ui.log" 2>&1 &
front=$!
trap 'kill "$back" "$front" 2>/dev/null || true; wait "$back" "$front" || true' EXIT
ready() {
  curl --noproxy '*' --max-time 1 -sf -o /dev/null http://127.0.0.1:21811/health &&
    curl --noproxy '*' --max-time 1 -sf -o /dev/null http://127.0.0.1:21812/signup
}
for n in {1..100}; do
  if ready; then break; fi
  kill -0 "$back"; kill -0 "$front"; sleep .2
done
ready && kill -0 "$back" && kill -0 "$front" && grep -q PRIVATE_AUTH_READY "$HOME/server.log" || exit 1
curl --noproxy '*' --max-time 10 -fsS http://127.0.0.1:21812/sw.js | cmp - webui/dist/sw.js
sha256sum webui/dist/sw.js
cd integrations/patchboard/apps/web
node --input-type=module <<'TEST_112'
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { localBoardCardAction } from "./test/helpers/local-board-card-actions.mjs";
import { navigateStyled } from "./test/helpers/styled-navigation.mjs";

const origin = process.env.PATCHBOARD_PRIVATE_ORIGIN, dir = origin + "/boards";
assert.equal(origin, "http://localhost:21812");
const contexts = [], errors = [], opt = {timeout: 20000};
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

/** Read or write through each browser's own authenticated local session. */
async function api(page, route, body, status = 200) {
  const result = await page.evaluate(async ({route, body}) => {
    const r = await fetch("/patchboard-private/api/" + route, {
      cache: "no-store",
      ...(body && {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(body)})
    });
    return {status: r.status, body: await r.json()};
  }, {route, body});
  assert.equal(result.status, status, route);
  return result.body;
}

/** Separate temporary profiles, virtual passkeys, real UI sign-up and service workers. */
async function signup(name) {
  const ctx = await chromium.launchPersistentContext(join(process.env.HOME, name), {
    executablePath: process.env.CHROMIUM, locale: "en-US", headless: true,
    viewport: {width: 1440, height: 900}, args: ["--disable-background-networking", "--disable-gpu",
      "--disable-dev-shm-usage", "--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]
  });
  contexts.push(ctx);
  await ctx.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === origin || ["data:", "blob:"].includes(url.protocol) ? route.continue() : route.abort();
  });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true
  }});
  await navigateStyled(page, origin + "/signup");
  await page.getByRole("button", {name: "Create account with passkey", exact: true}).click();
  await expect(page).toHaveURL(dir, opt);
  await expect.poll(() => page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistration())?.active?.state), opt).toBe("activated");
  const me = await api(page, "me");
  assert.ok(me.signedIn && me.accountId);
  console.log(name, "Chromium", ctx.browser().version(), "SW active");
  return {page, id: me.accountId};
}

/** Observe UI-created nodes only; never inject board state into IndexedDB. */
function readLocal(page, id, store) {
  return page.evaluate(async ({store, id}) => {
    const read = r => new Promise((ok, no) => {r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)});
    const db = await read(indexedDB.open("dim0"));
    try {
      const s = db.transaction(store, "readonly").objectStore(store);
      return await read(store === "oplog" ? s.getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])) : s.get(id));
    } finally { db.close(); }
  }, {store, id});
}

/** Drop a real file via the canvas input handler, not a pre-built upload or node. */
async function dropPng(page) {
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible(opt);
  const rect = await canvas.boundingBox();
  const dataTransfer = await page.evaluateHandle(async () => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 48;
    const ctx = c.getContext("2d"); ctx.fillStyle = "#1259af"; ctx.fillRect(0, 0, 64, 48);
    ctx.fillStyle = "#fff"; ctx.fillRect(8, 8, 24, 24);
    const blob = await new Promise(resolve => c.toBlob(resolve, "image/png"));
    const dt = new DataTransfer(); dt.items.add(new File([blob], "qa.png", {type: "image/png"}));
    return dt;
  });
  const pos = {dataTransfer, clientX: rect.x + rect.width * .38, clientY: rect.y + rect.height * .40};
  await canvas.dispatchEvent("dragover", pos);
  await canvas.dispatchEvent("drop", pos);
  await dataTransfer.dispose();
}

/** Compare the root control and the ordinary, edge-free sub-board path. */
async function verify(owner, viewer, nested) {
  const list = owner.getByRole("list", {name: "On this device"});
  const title = nested ? "Sub-board + PNG" : "Root PNG";
  await navigateStyled(owner, dir);
  await list.getByText("New Board", {exact: true}).click();
  await expect(owner).toHaveURL(/\/local\/.+/, opt);
  const local = owner.url(), id = new URL(local).pathname.split("/")[2], synced = dir + "/" + id;
  const findNode = async type => (await readLocal(owner, id, "oplog")).flatMap(row => row.batch.ops)
    .find(op => op.type === "node.add" && op.node.type === type)?.node ?? null;
  let parent = null;
  if (nested) {
    await owner.getByRole("button", {name: "More actions", exact: true}).click();
    await owner.getByRole("menuitem", {name: /^Sub-board/}).click();
    await expect(owner.getByRole("menu")).toHaveCount(0, opt);
    await owner.mouse.move(580, 310); await owner.mouse.down();
    await owner.mouse.move(850, 580, {steps: 10}); await owner.mouse.up();
    await expect.poll(() => findNode("folder"), opt).not.toBeNull();
    parent = (await findNode("folder")).id; assert.ok(parent);
    await navigateStyled(owner, local + "?root_id=" + parent);
  }
  await dropPng(owner);
  await expect.poll(() => findNode("image"), opt).not.toBeNull();
  const image = await findNode("image");
  assert.equal(image.data.parentId ?? null, parent);
  const source = image.data.properties.imageUrl.image.url;
  assert.match(source, /^data:image\/png;base64,/);
  const bytes = Buffer.from(source.split(",")[1], "base64");
  await navigateStyled(owner, dir);
  await list.getByRole("heading", {name: "Untitled board", exact: true}).dispatchEvent("dblclick");
  await list.getByRole("textbox").fill(title); await list.getByRole("textbox").press("Enter");
  const card = list.getByRole("button", {name: title, exact: true});
  await card.hover();
  const posts = [], verifies = [];
  const endpoint = origin + "/patchboard-private/api/boards/adopt";
  const listener = req => {
    if (req.method() !== "POST") return;
    if (req.url() === endpoint) posts.push(req.postDataJSON());
    if (req.url() === endpoint + "/verify-capture") verifies.push(req.postDataJSON());
  };
  owner.on("request", listener);
  await localBoardCardAction(card, "Enable sync").click();
  await expect.poll(async () => owner.url() === synced ? "synced"
    : (await owner.getByRole("alert").allTextContents()).join(" ") || "pending", opt).toBe("synced");
  assert.equal(posts.length, 1);
  const [command] = posts;
  if (nested) assert.deepEqual(verifies, [command]);
  assert.equal(command.boardId, id);
  assert.equal((await readLocal(owner, id, "boards")).kind, "synced");
  assert.equal(command.images.length, 1);
  const [sidecar] = command.images;
  assert.equal(sidecar.entityId, image.id);
  assert.equal(sidecar.sha256, sha(bytes));
  assert.deepEqual(Buffer.from(sidecar.base64, "base64"), bytes);
  const path = "/patchboard-private/api/assets?board_id=" + id + "&asset_id=" + sidecar.assetId;
  // Match local IDs and direct parent in both the wire command and server snapshots.
  const checkNodes = rows => {
    assert.equal(rows.length, nested ? 2 : 1);
    assert.ok(rows.every(r => r.kind === "node" && r.payload.graphUid === id));
    if (nested) {
      const folder = rows.find(r => r.payload.id === parent).payload;
      assert.equal(folder.style.type, "folder"); assert.equal(folder.parentId ?? null, null);
    }
    const child = rows.find(r => r.payload.id === image.id).payload;
    assert.equal(child.style.type, "image"); assert.equal(child.parentId ?? null, parent);
    assert.equal(child.properties.imageUrl.image.url, path);
  };
  checkNodes(command.entities);
  const checkSnapshot = async (page, role) => {
    const state = await api(page, "canvas?board_id=" + id);
    assert.equal(state.role, role); assert.equal(state.board_id, id);
    assert.ok(state.entities.every(row => row.id === row.payload.id));
    checkNodes(state.entities);
  };
  await checkSnapshot(owner, "owner");
  const fetchImage = () => viewer.evaluate(async url => {
    const r = await fetch(url, {cache: "no-store"});
    return {status: r.status, mime: r.headers.get("content-type"), bytes: [...new Uint8Array(await r.arrayBuffer())]};
  }, path);
  assert.equal((await fetchImage()).status, 403);
  const invite = await api(owner, "invite", {board_id: id, role: "viewer"}, 201);
  await api(viewer, "join", {board_id: id, token: new URL(invite.invite_url).searchParams.get("invite")});
  await navigateStyled(viewer, synced + (nested ? "?root_id=" + parent : ""));
  for (let n = 0; n < 2; n++) {
    if (n) await viewer.reload({waitUntil: "load"});
    await expect(viewer.locator("[data-canvas-host]")).toBeVisible(opt);
    if (nested) assert.equal(new URL(viewer.url()).searchParams.get("root_id"), parent);
    await checkSnapshot(viewer, "viewer");
    const result = await fetchImage();
    assert.equal(result.status, 200); assert.equal(result.mime, "image/png");
    assert.deepEqual(Buffer.from(result.bytes), bytes);
    assert.equal(sha(Buffer.from(result.bytes)), sidecar.sha256);
  }
  await navigateStyled(owner, local); await expect(owner).toHaveURL(synced, opt);
  await owner.reload({waitUntil: "load"});
  await expect(owner).toHaveURL(synced, opt); await checkSnapshot(owner, "owner");
  await navigateStyled(owner, dir); await owner.reload({waitUntil: "load"});
  await expect(owner.getByRole("list", {name: "Your boards"}).getByText(title, {exact: true})).toHaveCount(1, opt);
  await expect(list.getByText(title, {exact: true})).toHaveCount(0, opt);
  assert.equal((await api(owner, "boards")).boards.filter(row => row.board_id === id).length, 1);
  owner.off("request", listener);
  assert.equal(posts.length, 1);
  console.log(title, "PASS", JSON.stringify({bytes: bytes.length, sha256: sha(bytes), edges: 0,
    adoptions: posts.length, captureVerifications: verifies.length, sameIdsAndParent: true, redirect: true, listings: 1, viewer: [403, 200, 200]}));
}

try {
  const owner = await signup("owner"), viewer = await signup("viewer");
  assert.notEqual(owner.id, viewer.id);
  await verify(owner.page, viewer.page, false);
  await verify(owner.page, viewer.page, true);
  assert.deepEqual(errors, []);
} finally {
  for (const ctx of contexts) await ctx.close();
}
TEST_112
RUN_FIXTURE
