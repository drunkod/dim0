/** REST-only offline move of one ordinary Text between two existing root folders. */
export type OfflineReparentGuard = {
  source_id: string;
  source_version: number;
  target_version: number;
};
export type OfflineReparentRequest = {
  board_id: string;
  entities: [{ entity_id: string; expected_version: number }];
  parent_id: string;
  request_id: string;
  offline_guard: OfflineReparentGuard;
};
export type OfflineReparentRow = { id: string; kind: string; version: number; payload: unknown };
type Fields = Record<string, unknown>;
const object = (v: unknown): v is Fields => v !== null && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): v is Fields =>
  object(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const id = (v: unknown): v is string => typeof v === "string" && (uuid.test(v) || /^[a-f0-9]{32}$/i.test(v));
const key = (v: string) => v.replace(/-/g, "").toLowerCase();
const version = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v < Number.MAX_SAFE_INTEGER;

/** Reject aliases between participants, unknown fields and incomplete fences. Never normalize the wire IDs. */
export function isOfflineReparentRequest(input: unknown): input is OfflineReparentRequest {
  if (!exact(input, ["board_id", "entities", "parent_id", "request_id", "offline_guard"]) ||
      typeof input.board_id !== "string" || !uuid.test(input.board_id) ||
      typeof input.request_id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input.request_id) ||
      !Array.isArray(input.entities) || input.entities.length !== 1) return false;
  const note: unknown = input.entities[0], guard = input.offline_guard;
  return exact(note, ["entity_id", "expected_version"]) && version(note.expected_version) &&
    exact(guard, ["source_id", "source_version", "target_version"]) &&
    version(guard.source_version) && version(guard.target_version) &&
    id(note.entity_id) && id(guard.source_id) && id(input.parent_id) &&
    new Set([note.entity_id, guard.source_id, input.parent_id].map(key)).size === 3;
}

function plainNode(p: Fields, type: "folder" | "text"): boolean {
  if (p.type !== "note" || !object(p.style) || p.style.type !== type || p.deletedAt != null ||
      Object.hasOwn(p, "sheetParentId") || [p.style.groupIds, p.groupIds].some(groups =>
        groups !== undefined && (!Array.isArray(groups) || groups.length !== 0))) return false;
  // Native nodes carry empty URL/image/icon slots. Only type-only slots are safe.
  const props = p.properties === undefined ? {} : p.properties;
  if (!object(props) || props.inkData !== undefined || props.mimeType !== undefined) return false;
  for (const [name, kind] of Object.entries({url:"url", imageUrl:"image", iconData:"icon"})) {
    const slot = props[name];
    if (slot !== undefined && (!exact(slot, ["type"]) || slot.type !== kind)) return false;
  }
  if (props.emoji !== undefined && (!object(props.emoji) || !object(props.emoji.icon) ||
      props.emoji.icon.type !== "emoji" || typeof props.emoji.icon.emoji !== "string")) return false;
  if (/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets|"(?:assetId|asset_id|attachment|attachments)":)/i.test(JSON.stringify(p))) return false;
  const plain = (value: unknown, limit: number) => typeof value === "string" && value.length <= limit &&
    !/(?:\]\s*[([:]|\[\[|<\/?[a-z]|(?:https?|data|mailto|file|ftp):|www\.|(?:^|\n)[ \t]*:::page\b)/i.test(value);
  if (p.label !== undefined && (!object(p.label) || !plain(p.label.markdown, 2000))) return false;
  return type === "folder" && p.content === undefined ||
    exact(p.content, ["markdown"]) && plain(p.content.markdown, 16000);
}

/** Run on the full live board, both before journaling and inside the server transaction.
 * Fold IDs to detect duplicate identities and links, then require exact stored spelling. */
export function isOfflineReparentEligible(body: OfflineReparentRequest, rows: readonly OfflineReparentRow[]): boolean {
  if (!isOfflineReparentRequest(body)) return false;
  const guard = body.offline_guard, note = body.entities[0];
  const wanted = new Map([
    [key(note.entity_id), {raw:note.entity_id, version:note.expected_version, type:"text"}],
    [key(guard.source_id), {raw:guard.source_id, version:guard.source_version, type:"folder"}],
    [key(body.parent_id), {raw:body.parent_id, version:guard.target_version, type:"folder"}],
  ] as const);
  const seen = new Set<string>();
  for (const row of rows) {
    const p = row.payload;
    if (!object(p) || !id(row.id)) return false;
    if (row.kind === "link" && [p.source, p.target].some(end => id(end) && wanted.has(key(end)))) return false;
    const k = key(row.id), participant = wanted.get(k);
    if (!participant) continue;
    if (seen.has(k) || row.kind !== "node" || row.id !== participant.raw || p.id !== row.id ||
        p.graphUid !== body.board_id || row.version !== participant.version || p.version !== row.version ||
        !plainNode(p, participant.type) ||
        (participant.type === "text" ? p.parentId !== guard.source_id : p.parentId != null)) return false;
    seen.add(k);
  }
  return seen.size === 3;
}

/** Browser equivalent of the existing Jazz canvas batch receipt UUID. */
export async function offlineReparentReceiptId(boardId: string, accountId: string, requestId: string): Promise<string> {
  const identity = ["dim0:canvas-batch:receipt:v1", boardId, accountId, requestId].join("\0");
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity)), 0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const h = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return [h.slice(0,8), h.slice(8,12), h.slice(12,16), h.slice(16,20), h.slice(20)].join("-");
}
