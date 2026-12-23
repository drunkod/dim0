/** Disposable exact-preimage test for the dormant Page incarnation evidence migration.
 * Legacy lifetime/settings/receipt/shared rows survive migration and restart unchanged;
 * no historical provenance is inferred. This uses only a temporary SQLite store.
 */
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

const base = "1e993059e0e9f6939d558ac85d8485ed404a9746";
const schemaPath = "integrations/patchboard/packages/jazz-schema";
const currentSchemaDir = fileURLToPath(new URL("../../../packages/jazz-schema/", import.meta.url));

test("migrate exact cbd6196f1795 Page snapshot without backfilling incarnation evidence", { timeout: 60000 }, async () => {
  const temp = await mkdtemp(join(tmpdir(), "dim0-page-incarnation-migration-"));
  const oldDir = join(temp, schemaPath), store = join(temp, "jazz");
  const boardId = randomUUID(), ownerId = randomUUID(), memberId = randomUUID();
  const activeConfigId = randomUUID(), inactiveConfigId = randomUUID();
  const activeLifetimeId = randomUUID(), inactiveLifetimeId = randomUUID();
  const activeLifetimeRowId = randomUUID(), inactiveLifetimeRowId = randomUUID();
  const activeSettingsId = randomUUID(), inactiveSettingsId = randomUUID();
  const activeReceiptId = randomUUID(), inactiveReceiptId = randomUUID();
  const activeSaveAttemptId = randomUUID();
  const entityId = randomUUID();
  const activeBinding = { accountId: memberId, boardId, pageId: activeConfigId, membershipEpoch: memberId, lifetimeId: activeLifetimeId };
  const inactiveBinding = { accountId: memberId, boardId, pageId: inactiveConfigId, membershipEpoch: memberId, lifetimeId: inactiveLifetimeId };
  const lifetimes = [
    { boardId, configEntityId: activeConfigId, lifetimeId: activeLifetimeId, active: true },
    { boardId, configEntityId: inactiveConfigId, lifetimeId: inactiveLifetimeId, active: false },
  ];
  const settings = [
    { ...activeBinding, version: 3, hideOptionalDescription: true, meetingPlace: "first" },
    { ...inactiveBinding, version: 8, hideOptionalDescription: false, meetingPlace: "normal" },
  ];
  const receipts = [
    { ...activeBinding, requestId: "active-legacy-save", version: 3, changed: true, fingerprint: "active-fingerprint" },
    { ...inactiveBinding, requestId: "inactive-legacy-save", version: 8, changed: false, fingerprint: "inactive-fingerprint" },
  ];
  // Inert historical storage data; no grant or authorization is created.
  const activeSaveAttempt = {
    ...activeBinding,
    admissionId: activeSaveAttemptId,
    grantId: "storage-only-grant-marker", subjectId: "storage-only-subject-marker",
    clientId: "storage-only-client-marker", resource: "storage-only-resource-marker",
    authorityStoreId: "storage-only-authority-store-marker",
    layerId: null, requestId: receipts[0].requestId, fingerprint: receipts[0].fingerprint,
    grantVersion: 4, expectedVersion: 2, version: 3, openedAtMs: 1_767_000_000_000,
    changed: true, businessReplay: false,
  };
  const sharedEntity = {
    boardId, kind: "node", payload: { id: entityId, graphUid: boardId, type: "note", version: 11, label: { markdown: "Shared legacy page" } },
    version: 11, updatedBy: ownerId, deleted: false,
  };
  const before = process.env.JAZZ_APP_DIR;
  let server;
  try {
    const gitRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: currentSchemaDir, encoding: "utf8" }).trim();
    const archive = execFileSync("git", ["archive", base, schemaPath], { cwd: gitRoot, maxBuffer: 40 * 1024 * 1024 });
    execFileSync("tar", ["-x", "-C", temp], { input: archive });
    await symlink(join(currentSchemaDir, "node_modules"), join(oldDir, "node_modules"), "dir");
    const { app: old } = await import(pathToFileURL(join(oldDir, "jazz.generated.ts")).href);
    const { default: oldPermissions } = await import(pathToFileURL(join(oldDir, "private.permissions.json")).href, { with: { type: "json" } });
    assert.equal(Object.hasOwn(old, "pageConfigIncarnationEvidence"), false, "preimage must not contain the new evidence table");

    const open = (model, permissions) => createJazz({ app: model, permissions, store: sqlite({ path: store }), authenticate: () => null }).ready();
    process.env.JAZZ_APP_DIR = oldDir;
    server = await open(old, oldPermissions);
    await server.db.insert(old.boards, { title: "Migration fixture", ownerId, visibility: "private" }, { id: boardId }).wait({ tier: "global" });
    await server.db.insert(old.boardMembers, { boardId, userId: memberId, role: "viewer", roleVersion: 4 }, { id: memberId }).wait({ tier: "global" });
    await server.db.insert(old.pageConfigLifetimes, lifetimes[0], { id: activeLifetimeRowId }).wait({ tier: "global" });
    await server.db.insert(old.pageConfigLifetimes, lifetimes[1], { id: inactiveLifetimeRowId }).wait({ tier: "global" });
    await server.db.insert(old.pagePersonalSettings, settings[0], { id: activeSettingsId }).wait({ tier: "global" });
    await server.db.insert(old.pagePersonalSettings, settings[1], { id: inactiveSettingsId }).wait({ tier: "global" });
    await server.db.insert(old.pagePersonalReceipts, receipts[0], { id: activeReceiptId }).wait({ tier: "global" });
    await server.db.insert(old.pagePersonalReceipts, receipts[1], { id: inactiveReceiptId }).wait({ tier: "global" });
    await server.db.insert(old.pagePersonalSaveAttempts, activeSaveAttempt, { id: activeSaveAttemptId }).wait({ tier: "global" });
    await server.db.insert(old.canvasEntities, sharedEntity, { id: entityId }).wait({ tier: "global" });
    await server.close(); server = null;

    process.env.JAZZ_APP_DIR = currentSchemaDir;
    for (let reopen = 0; reopen < 2; reopen++) {
      server = await open(app, privatePermissions);
      const db = server.db;
      const assertRow = (row, expected) => {
        assert.ok(row);
        for (const [key, value] of Object.entries(expected)) assert.deepEqual(row[key], value, key);
      };
      assertRow(await db.one(app.boards.where({ id: boardId })), { title: "Migration fixture", ownerId, visibility: "private" });
      assertRow(await db.one(app.boardMembers.where({ id: memberId })), { boardId, userId: memberId, role: "viewer", roleVersion: 4 });
      assertRow(await db.one(app.pageConfigLifetimes.where({ id: activeLifetimeRowId })), lifetimes[0]);
      assertRow(await db.one(app.pageConfigLifetimes.where({ id: inactiveLifetimeRowId })), lifetimes[1]);
      assertRow(await db.one(app.pagePersonalSettings.where({ id: activeSettingsId })), settings[0]);
      assertRow(await db.one(app.pagePersonalSettings.where({ id: inactiveSettingsId })), settings[1]);
      assertRow(await db.one(app.pagePersonalReceipts.where({ id: activeReceiptId })), receipts[0]);
      assertRow(await db.one(app.pagePersonalReceipts.where({ id: inactiveReceiptId })), receipts[1]);
      assertRow(await db.one(app.pagePersonalSaveAttempts.where({ id: activeSaveAttemptId })), { id: activeSaveAttemptId, ...activeSaveAttempt });
      assertRow(await db.one(app.canvasEntities.where({ id: entityId })), sharedEntity);
      assert.deepEqual(await db.all(app.pageConfigIncarnationEvidence), [], "legacy rows must not mint historical provenance");
      await server.close(); server = null;
    }
    console.log("PAGE_INCARNATION_MIGRATION_PASS", JSON.stringify({ from: "cbd6196f1795", to: "52c0a4b33f61", reopenedTwice: true, activeAndInactiveLifetimePreserved: true, settingsAndReceiptsPreserved: true, sharedRowsPreserved: true, evidenceRows: 0 }));
  } finally {
    await server?.close();
    if (before === undefined) delete process.env.JAZZ_APP_DIR; else process.env.JAZZ_APP_DIR = before;
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
  }
});
