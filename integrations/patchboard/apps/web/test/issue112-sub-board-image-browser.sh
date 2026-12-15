#!/usr/bin/env bash
# DIM0 #112: ordinary sub-board + one PNG or a PNG/JPEG pair (+ optional Text), no connectors, production PWA.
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
async function dropImage(page, mime) {
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible(opt);
  const rect = await canvas.boundingBox();
  const dataTransfer = await page.evaluateHandle(async type => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 48;
    const ctx = c.getContext("2d");
    ctx.fillStyle = type === "image/png" ? "#1259af" : "#b82964"; ctx.fillRect(0, 0, 64, 48);
    ctx.fillStyle = "#fff"; ctx.fillRect(8, 8, 24, 24);
    const blob = await new Promise(resolve => c.toBlob(resolve, type));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], type === "image/png" ? "qa.png" : "qa.jpg", {type}));
    return dt;
  }, mime);
  const x = mime === "image/png" ? .30 : .70;
  const pos = {dataTransfer, clientX: rect.x + rect.width * x, clientY: rect.y + rect.height * .40};
  await canvas.dispatchEvent("dragover", pos);
  await canvas.dispatchEvent("drop", pos);
  await dataTransfer.dispose();
}

/** Confirm the Viewer painted the PNG and, for the pair, a separate JPEG.
 * The fixture adds black text below the images, within a blank region of the pair control.
 * Use broad color tolerances for canvas filtering, grain and JPEG compression. */
async function checkPaint(viewer, pair, withText) {
  await expect.poll(async () => {
    const screenshot = await viewer.screenshot({type: "png", animations: "disabled"});
    return viewer.evaluate(async ({base64, pair, withText}) => {
      const bytes = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], {type: "image/png"}));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      image.close();
      const {width, height} = canvas;
      const pixels = ctx.getImageData(0, 0, width, height).data;
      let blue = 0, pink = 0, ink = 0;
      const columns = new Set();
      for (let y = 80; y < height - 90; y++) {
        for (let x = 0; x < width; x++) {
          const i = 4 * (y * width + x);
          const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
          if (r < 45 && g > 65 && g < 110 && b > 150 && b < 200 && (!pair || x < width / 2)) blue++;
          if (r > 160 && r < 210 && g < 65 && b > 80 && b < 120 && x > width / 2) pink++;
          if (pair && x > 600 && x < 820 && y > 540 && y < 690 && Math.max(r, g, b) < 120) {
            ink++; columns.add(x);
          }
        }
      }
      const textPainted = ink > 80 && columns.size > 45;
      return blue > 5000 && (!pair || (pink > 5000 && (withText ? textPainted : ink === 0)));
    }, {base64: screenshot.toString("base64"), pair, withText});
  }, opt).toBe(true);
}

/** Double-click blank canvas to create Text. The toolbar's Note action creates a Sheet. */
async function createText(owner, id, parent, added) {
  const markdown = "DIM0 board 112";
  await owner.keyboard.press("Escape");
  await owner.mouse.dblclick(705, 600);
  const editor = owner.locator("textarea:focus");
  await expect(editor).toBeVisible(opt);
  await editor.fill(markdown);
  await editor.press("Escape");
  await expect.poll(() => added("text"), opt).toHaveLength(1);
  const [text] = await added("text");
  assert.ok(text.id); assert.equal(text.data.parentId, parent);
  await expect.poll(async () => (await readLocal(owner, id, "oplog")).flatMap(row => row.batch.ops)
    .some(op => op.type === "node.update" && op.id === text.id && op.patch.content === markdown), opt).toBe(true);
  return {id: text.id, markdown};
}

/** Compare the three controls with a folder containing two images and one Text. */
async function verify(owner, viewer, nested, pair = false, withText = false) {
  const list = owner.getByRole("list", {name: "On this device"});
  const title = withText ? "Sub-board + PNG, JPEG and Text" : pair ? "Sub-board + PNG and JPEG" : nested ? "Sub-board + PNG" : "Root PNG";
  await navigateStyled(owner, dir);
  await list.getByText("New Board", {exact: true}).click();
  await expect(owner).toHaveURL(/\/local\/.+/, opt);
  const local = owner.url(), id = new URL(local).pathname.split("/")[2], synced = dir + "/" + id;
  const added = async type => (await readLocal(owner, id, "oplog")).flatMap(row => row.batch.ops)
    .filter(op => op.type === "node.add" && op.node.type === type).map(op => op.node);
  let parent = null;
  if (nested) {
    await owner.getByRole("button", {name: "More actions", exact: true}).click();
    await owner.getByRole("menuitem", {name: /^Sub-board/}).click();
    await expect(owner.getByRole("menu")).toHaveCount(0, opt);
    await owner.mouse.move(580, 310); await owner.mouse.down();
    await owner.mouse.move(850, 580, {steps: 10}); await owner.mouse.up();
    await expect.poll(() => added("folder"), opt).toHaveLength(1);
    parent = (await added("folder"))[0].id; assert.ok(parent);
    await navigateStyled(owner, local + "?root_id=" + parent);
  }
  // The drop handler re-encodes files; compare against the bytes persisted by the UI.
  const images = [];
  for (const mime of pair ? ["image/png", "image/jpeg"] : ["image/png"]) {
    await dropImage(owner, mime);
    await expect.poll(() => added("image"), opt).toHaveLength(images.length + 1);
    const image = (await added("image"))[images.length];
    assert.equal(image.data.parentId ?? null, parent);
    const [header, data] = image.data.properties.imageUrl.image.url.split(",");
    assert.equal(header, "data:" + mime + ";base64");
    images.push({id: image.id, mime, bytes: Buffer.from(data, "base64")});
  }
  const text = withText ? await createText(owner, id, parent, added) : null;
  assert.equal(new Set(images.map(image => image.id)).size, images.length);
  assert.equal(new Set(images.map(image => sha(image.bytes))).size, images.length);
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
    : "adoptions=" + posts.length + " " + (await owner.getByRole("alert").allTextContents()).join(" "), opt).toBe("synced");
  assert.equal(posts.length, 1);
  const [command] = posts;
  if (nested) assert.deepEqual(verifies, [command]);
  assert.equal(command.boardId, id);
  assert.equal((await readLocal(owner, id, "boards")).kind, "synced");
  assert.deepEqual(command.images.map(row => row.entityId), images.map(image => image.id).sort());
  assert.equal(new Set(command.images.map(row => row.assetId)).size, images.length);
  const assets = images.map(({id: entityId, mime, bytes}) => {
    const sidecar = command.images.find(row => row.entityId === entityId);
    assert.equal(sidecar.mime, mime);
    assert.equal(sidecar.sha256, sha(bytes));
    assert.deepEqual(Buffer.from(sidecar.base64, "base64"), bytes);
    const path = "/patchboard-private/api/assets?board_id=" + id + "&asset_id=" + sidecar.assetId;
    return {entityId, mime, bytes, path};
  });
  // Match local IDs and direct parent in both the wire command and server snapshots.
  const checkNodes = rows => {
    assert.equal(rows.length, images.length + (nested ? 1 : 0) + (text ? 1 : 0));
    assert.equal(new Set(rows.map(r => r.payload.id)).size, rows.length);
    if (text) {
      const note = rows.find(row => row.payload.id === text.id).payload;
      assert.equal(note.type, "note"); assert.equal(note.style.type, "text");
      assert.equal(note.parentId, parent); assert.equal(note.content.markdown, text.markdown);
    }
    assert.ok(rows.every(r => r.kind === "node" && r.payload.graphUid === id));
    if (nested) {
      const folder = rows.find(r => r.payload.id === parent).payload;
      assert.equal(folder.style.type, "folder"); assert.equal(folder.parentId ?? null, null);
    }
    for (const {entityId, path} of assets) {
      const child = rows.find(r => r.payload.id === entityId).payload;
      assert.equal(child.style.type, "image"); assert.equal(child.parentId ?? null, parent);
      assert.equal(child.properties.imageUrl.image.url, path);
    }
  };
  checkNodes(command.entities);
  const checkSnapshot = async (page, role) => {
    const state = await api(page, "canvas?board_id=" + id);
    assert.equal(state.role, role); assert.equal(state.board_id, id);
    assert.ok(state.entities.every(row => row.id === row.payload.id));
    checkNodes(state.entities);
  };
  await checkSnapshot(owner, "owner");
  const fetchImage = path => viewer.evaluate(async url => {
    const r = await fetch(url, {cache: "no-store"});
    return {status: r.status, mime: r.headers.get("content-type"), bytes: [...new Uint8Array(await r.arrayBuffer())]};
  }, path);
  for (const {path} of assets) assert.equal((await fetchImage(path)).status, 403);
  await api(viewer, "canvas?board_id=" + id, undefined, 403);
  await owner.getByRole("button", {name: "Share this board", exact: true}).click(opt);
  const dialog = owner.getByRole("dialog");
  await dialog.getByRole("radio", {name: "View", exact: true}).click(opt);
  await dialog.getByRole("button", {name: "Create link", exact: true}).click(opt);
  const invite = new URL(await dialog.getByLabel("Invitation link").inputValue(opt));
  assert.equal(invite.origin, origin);
  assert.equal(invite.pathname, "/share/join/" + id);
  assert.ok(invite.hash.startsWith("#invite="));
  await navigateStyled(viewer, invite.href);
  await viewer.getByRole("button", {name: "Accept invitation", exact: true}).click(opt);
  await expect(viewer).toHaveURL(synced, opt);
  await navigateStyled(viewer, synced + (nested ? "?root_id=" + parent : ""));
  for (let n = 0; n < 2; n++) {
    if (n) await viewer.reload({waitUntil: "load"});
    await expect(viewer.locator("[data-canvas-host]")).toBeVisible(opt);
    if (nested) assert.equal(new URL(viewer.url()).searchParams.get("root_id"), parent);
    await expect(viewer.getByText("Read-only", {exact: true})).toBeVisible(opt);
    await checkPaint(viewer, pair, withText);
    await checkSnapshot(viewer, "viewer");
    for (const {path, mime, bytes} of assets) {
      const result = await fetchImage(path);
      assert.equal(result.status, 200); assert.equal(result.mime, mime);
      assert.deepEqual(Buffer.from(result.bytes), bytes);
    }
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
  console.log(title, "PASS", JSON.stringify({assets: assets.map(({mime, bytes}) => ({mime, bytes: bytes.length, sha256: sha(bytes)})),
    ...(text && {text: text.markdown, textPaintedBeforeAndAfterReload: true}),
    uiInviteAndAccept: true, edges: 0, viewerPaintedBeforeAndAfterReload: true,
    adoptions: posts.length, captureVerifications: verifies.length, sameIdsAndParent: true, redirect: true, listings: 1, viewer: [403, 200, 200]}));
}

try {
  const owner = await signup("owner"), viewer = await signup("viewer");
  assert.notEqual(owner.id, viewer.id);
  await verify(owner.page, viewer.page, false);
  await verify(owner.page, viewer.page, true);
  await verify(owner.page, viewer.page, true, true);
  await verify(owner.page, viewer.page, true, true, true);
  assert.deepEqual(errors, []);
} finally {
  for (const ctx of contexts) await ctx.close();
}
TEST_112
RUN_FIXTURE
