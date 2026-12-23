import type { Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import {
  CanvasInvalid, CanvasPermissionDenied, projectCanvasEntity, resolveCanvasFolderPath,
  type CanvasEntity,
} from "../canvas-entity-service.ts";

type Reader = Pick<Db, "one" | "all">;
type PageKey = Readonly<{ accountId: string; boardId: string; pageId: string }>;
/** Trusted grant/session supplies account and board; its binding supplies the layer.
 * Neither a client-supplied actor nor a UI/Applet projection is evidence of access. */
export type CanonicalPageBinding = PageKey & Readonly<{ layerId: string | null }>;
export type CanonicalPageLocation = Omit<CanonicalPageBinding, "pageId">;
export class PageCanonicalUnavailable extends Error {
  constructor() { super("PERSONAL_PAGE_UNAVAILABLE"); this.name = "PageCanonicalUnavailable"; }
}
const deny = (): never => { throw new PageCanonicalUnavailable(); };
const entityId = (v: unknown): v is string =>
  typeof v === "string" && /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(v);
const object = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const md = (v: unknown) => object(v)?.markdown;
const style = (r: CanvasEntity | undefined) =>
  r?.kind === "node" && r.payload.type === "note" ? object(r.payload.style)?.type : undefined;
const ordinary = (r: CanvasEntity | undefined) => style(r) === "text" || style(r) === "rectangle";
const hasOnly = (v: Record<string, unknown>, ...keys: string[]) => Object.keys(v).every(k => keys.includes(k));

/** Match the saved native Page declaration, not the Applet-only fallback. Only ID
 * and scope leave the resolver. Invalid/missing references cannot create a binding. */
function validBody(row: CanvasEntity, rows: ReadonlyMap<string, CanvasEntity>): boolean {
  const raw = md(row.payload.content);
  if (typeof raw !== "string" || raw.length > 16_000) return false;
  let cfg: Record<string, unknown> | null;
  try { cfg = object(JSON.parse(raw)); } catch { return false; }
  if (!cfg) return false;
  const template = Object.hasOwn(cfg, "template") ? cfg.template : "cards";
  if (template === "cards") {
    if (!hasOnly(cfg, "template", "blocks") || !Array.isArray(cfg.blocks) ||
        cfg.blocks.length < 1 || cfg.blocks.length > 12) return false;
    const ids = new Set<string>();
    return cfg.blocks.every(item => {
      const b = object(item);
      if (!b || !hasOnly(b, "blockId", "entityId", "fields") || typeof b.blockId !== "string" ||
          !/^[a-zA-Z0-9_-]{1,64}$/.test(b.blockId) || ids.has(b.blockId) || !entityId(b.entityId) ||
          b.entityId === row.id || !ordinary(rows.get(b.entityId)) || !Array.isArray(b.fields) ||
          b.fields.length < 1 || b.fields.length > 2 || new Set(b.fields).size !== b.fields.length ||
          !b.fields.every(f => f === "title" || f === "text")) return false;
      ids.add(b.blockId);
      return true;
    });
  }
  if (!entityId(cfg.frameId)) return false;
  const frame = rows.get(cfg.frameId);
  if (!frame || style(frame) !== "slide") return false;
  const p = object(frame.payload.properties);
  const pos = object(object(p?.nodePosition)?.position), size = object(object(p?.nodeSize)?.size);
  const good = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!good(pos?.x) || !good(pos?.y) || !good(size?.width) || size.width <= 0 ||
      !good(size?.height) || size.height <= 0 || !Number.isFinite(pos.x + size.width) ||
      !Number.isFinite(pos.y + size.height)) return false;
  if (template === "performance-queue") return hasOnly(cfg, "template", "frameId");
  if (template === "catalog") return hasOnly(cfg, "template", "frameId", "prefix") &&
    (!Object.hasOwn(cfg, "prefix") || typeof cfg.prefix === "string" && cfg.prefix.length <= 240);
  if (template !== "schedule" && template !== "chronicle") return false;
  if (!hasOnly(cfg, "template", "frameId", "timeZone") || typeof cfg.timeZone !== "string" ||
      cfg.timeZone.length > 120 || !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(cfg.timeZone)) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: cfg.timeZone }); return true; } catch { return false; }
}

/** Invoke INSIDE the same serializable Jazz transaction as the guarded write/read.
 * No nested transaction, new Db, scope widening, external notification or mutation.
 * Storage failures propagate; lack of an affirmative answer does not prove revocation. */
export async function resolveCanonicalPageInTransaction(tx: Reader, binding: CanonicalPageBinding): Promise<PageKey> {
  return resolve(tx,binding,binding.pageId);
}

/** Discover from the authorized saved layer, never a UI root, title or Applet.
 * Callers still bind and verify their own membership/authority and lifetime. */
export async function discoverCanonicalPageInTransaction(tx: Reader, location: CanonicalPageLocation): Promise<PageKey> {
  return resolve(tx,location,null);
}

async function resolve(tx: Reader, { accountId, boardId, layerId }: CanonicalPageLocation,
  expectedPageId: string | null,
): Promise<PageKey> {
  if (!entityId(accountId) || !entityId(boardId) ||
      (expectedPageId !== null && !entityId(expectedPageId)) ||
      (layerId !== null && !entityId(layerId))) return deny();
  const board = await tx.one(app.boards.where({ id: boardId }));
  if (!board || board.id !== boardId || board.visibility !== "private") return deny();
  if (board.ownerId !== accountId) {
    const members = await tx.all(app.boardMembers.where({ boardId, userId: accountId }));
    const m = members[0];
    if (members.length !== 1 || !m || m.boardId !== boardId || m.userId !== accountId ||
        !["viewer", "editor", "admin"].includes(m.role)) return deny();
  }
  if (layerId !== null) {
    let path: Awaited<ReturnType<typeof resolveCanvasFolderPath>>;
    try { path = await resolveCanvasFolderPath(tx, boardId, layerId); }
    catch (e) { if (e instanceof CanvasInvalid || e instanceof CanvasPermissionDenied) return deny(); throw e; }
    if (path.at(-1)?.id !== layerId || path.some((r, i) => {
      const previous = i === 0 ? null : path[i - 1];
      if (previous === undefined) return true;
      return r.boardId !== boardId || r.payload.graphUid !== boardId ||
        Object.hasOwn(r.payload, "sheetParentId") ||
        (r.payload.parentId ?? null) !== (previous === null ? null : previous.id);
    })) return deny();
  }
  const live = await tx.all(app.canvasEntities.where({ boardId, kind: "node", deleted: false }));
  const rows = new Map<string, CanvasEntity>();
  for (const raw of live) {
    if (raw.boardId !== boardId || raw.deleted || raw.kind !== "node") continue;
    const r = projectCanvasEntity(raw);
    if (r.payload.graphUid !== boardId || (r.payload.parentId ?? null) !== layerId ||
        Object.hasOwn(r.payload, "sheetParentId")) continue;
    if (rows.has(r.id) || !Number.isSafeInteger(r.version) || r.version < 1) return deny();
    rows.set(r.id, r);
  }
  const configs = [...rows.values()].filter(r => {
    const label = md(r.payload.label);
    return ordinary(r) && typeof label === "string" && label.trim() === "DIM0 Community Page";
  });
  const row = configs[0];
  if (configs.length !== 1 || !row || (expectedPageId !== null && row.id !== expectedPageId) || !validBody(row, rows)) return deny();
  return { accountId, boardId, pageId: row.id };
}
