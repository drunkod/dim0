/**
 * Unmounted, single-board provenance probe, NOT an application tenant resolver.
 * Jazz's workspace bindings are shadow ancestry, not authority. Here a synthetic
 * tenant owns one disposable store. Only that store's serializable callbacks
 * and the exact handle minted at setup can pair; neither comes from JSON.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Db } from "jazz-tools";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { claimBearerInvitation } from "../../src/account-adapters/bearer-invitation-claim.ts";
import type { AnalyzerScope } from "../../src/analyzer-release-policy.ts";
import { bindAnalyzerSource, type AnalyzerSourceBinding } from "../../src/analyzer-source-binding.ts";
import {
  CanvasInvalid, CanvasPermissionDenied, projectCanvasEntity, validateCanvasPayload, type CanvasPayload,
} from "../../src/canvas-entity-service.ts";
import { createTypedCanvasNote } from "../../src/canvas-note-create.ts";
import { assertAnalyzerAccess } from "../../src/portable-analyzer-results.ts";

export type CanonicalSourceAuthority = Readonly<{ tenantId: string; boardId: string }>;
/** Trusted session actor and configured source; never populate from a confirmation. */
export type CanonicalSourceTarget = CanonicalSourceAuthority & Readonly<{ actorId: string; sourceId: string }>;
type Boundary = {
  authority: CanonicalSourceAuthority;
  sourceId: string;
  owner: string;
  editor: string;
  viewer: string;
  template: CanvasPayload;
};
const active = new WeakMap<object, Boundary>();

/** Register actual Jazz transactions, not pre- or post-commit reads. */
function scopedDatabase(db: Db, boundary: Boundary): Db {
  const transact: Db["serializableTransaction"] = callback =>
    db.serializableTransaction(async tx => {
      active.set(tx, boundary);
      try { return await callback(tx); }
      finally { active.delete(tx); }
    });
  return new Proxy(db, {
    get(target, key) {
      if (key === "serializableTransaction") return transact;
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export async function readCanonicalAnalyzerSource(
  tx: Pick<Db, "one" | "all">, authority: CanonicalSourceAuthority, target: CanonicalSourceTarget,
): Promise<Readonly<{ scope: AnalyzerScope; source: AnalyzerSourceBinding }> | null> {
  const fixture = active.get(tx);
  if (!fixture || fixture.authority !== authority || !target) return null;
  const { actorId, tenantId, boardId, sourceId } = target;
  if (tenantId !== authority.tenantId || boardId !== authority.boardId || sourceId !== fixture.sourceId
    || ![fixture.owner, fixture.editor, fixture.viewer].includes(actorId)) return null;

  try {
    const board = await tx.one(app.boards.where({ id: boardId }));
    if (!board || board.ownerId !== fixture.owner || board.visibility !== "private") return null;

    // private.permissions: every board member and the owner can read every
    // live canvas row. Refuse ambiguous, extra or non-prototype principals;
    // assertAnalyzerAccess itself calls the canonical canvas checkAccess.
    const members = await tx.all(app.boardMembers.where({ boardId }));
    const readers = new Map<string, NonNullable<AnalyzerScope["role"]>>([[board.ownerId, "owner"]]);
    for (const { userId, role } of members) {
      if (readers.has(userId) || (userId !== fixture.editor && userId !== fixture.viewer)
        || (role !== "editor" && role !== "viewer")) return null;
      readers.set(userId, role);
    }
    const role = readers.get(actorId);
    if (!role || readers.get(fixture.viewer) !== "viewer") return null;
    for (const userId of readers.keys()) await assertAnalyzerAccess(tx, boardId, userId, "read");

    // Deliberately only one live row. No graph traversal, links, private
    // subtrees, attachments, alternate metadata or Markdown references.
    const rows = await tx.all(app.canvasEntities.where({ boardId, deleted: false }).limit(2));
    const row = rows[0];
    if (rows.length !== 1 || !row || row.id !== sourceId || row.boardId !== boardId
      || row.deleted !== false || row.kind !== "node") return null;
    const { payload, id, version } = projectCanvasEntity(row);
    validateCanvasPayload(boardId, row.kind, payload);
    if (id !== sourceId || (payload.version !== 1 && payload.version !== version)) return null;
    const content = payload.content;
    if (!content || typeof content !== "object" || Array.isArray(content)) return null;
    const text = content.markdown;
    if (typeof text !== "string" || !/^[\p{L}\p{M}\p{N} .,!?\n\r-]+$/u.test(text)
      || !isDeepStrictEqual(payload, { ...fixture.template, version: payload.version, content: { markdown: text } })) {
      return null;
    }
    const source = bindAnalyzerSource({
      tenantId, boardId, sourceId, version, kind: "text", text, direct: true, deleted: false,
      visibleToAllBoardReaders: true,
    });
    const scope = Object.freeze({ tenantId, boardId, actorId, role, privateBoard: true });
    return source ? Object.freeze({ scope, source }) : null;
  } catch (error) {
    if (error instanceof CanvasInvalid || error instanceof CanvasPermissionDenied) return null;
    throw error; // No proof on infrastructure failure.
  }
}

export async function createCanonicalAnalyzerSourceFixture() {
  process.env.JAZZ_APP_DIR = new URL("../../../../packages/jazz-schema", import.meta.url).pathname;
  const path = await mkdtemp(join(tmpdir(), "dim0-private-source-"));
  const tenantId = randomUUID(), boardId = randomUUID(), sourceId = randomUUID();
  const authority = Object.freeze({ tenantId, boardId });
  const viewerSubject = randomUUID();
  const request = new Request("https://fixture.invalid/");
  const server = createJazz({
    app, permissions, store: sqlite({ path }),
    // In-memory session stand-in only; do not start a listener or trust headers.
    authenticate: req => req === request
      ? { userId: viewerSubject, expiresAt: Math.floor(Date.now() / 1000) + 3600 } : null,
  });
  async function close() {
    try { await server.close(); }
    finally { await rm(path, { recursive: true, force: true }); }
  }
  try {
    await server.ready();
    const db = server.db;
    const owner = await server.createAccountFor(randomUUID());
    const editor = await server.createAccountFor(randomUUID());
    const viewer = await server.createAccountFor(viewerSubject);
    const outsider = await server.createAccountFor(randomUUID());
    await db.insert(app.boards, { title: "Synthetic board", ownerId: owner }, { id: boardId }).wait({ tier: "global" });
    const { payload } = await createTypedCanvasNote(db, boardId, owner, {
      id: sourceId, note_type: "text", title: "Probe", x: 0, y: 0, markdown: "Synthetic source A.",
    });
    const viewerDb = await server.forReqUser(request);
    if (await viewerDb.one(app.canvasEntities.where({ id: sourceId }))) throw new Error("Visible before invitation");

    async function invite(userId: string, role: "editor" | "viewer") {
      const token = createHash("sha256").update(randomUUID()).digest("hex");
      await db.insert(app.boardInvites, {
        boardId, token, intendedUserId: userId, role, singleUse: true, expiresAtEpochMs: null,
      }).wait({ tier: "global" });
      await claimBearerInvitation(db, boardId, token, userId);
      const member = await db.one(app.boardMembers.where({ boardId, userId }));
      if (member?.role !== role) throw new Error("Missing membership");
      return member.id;
    }
    const editorMemberId = await invite(editor, "editor");
    const viewerMemberId = await invite(viewer, "viewer");
    const boundary = { authority, sourceId, owner, editor, viewer, template: structuredClone(payload) };
    return {
      db: scopedDatabase(db, boundary), viewerDb, authority, tenantId, boardId, sourceId, payload,
      owner, editor, viewer, outsider, editorMemberId, viewerMemberId, close,
      target: (actorId: string) => Object.freeze({ tenantId, boardId, sourceId, actorId }),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
