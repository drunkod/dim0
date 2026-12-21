import type { readNativeCanvasSnapshot } from "../board-visibility.ts";
import { projectParticipantView } from "./read-projection.ts";

type Snapshot = Awaited<ReturnType<typeof readNativeCanvasSnapshot>>;
type RecordRow = Snapshot["entities"][number];
type Scope = Readonly<{ accountId: string; boardId: string; layerId: string | null }>;
const unavailable = () => ({ status: 404 as const, body: { error: "CHRONICLE_UNAVAILABLE" } });
const object = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const markdown = (v: unknown) => {
  const value = object(v)?.markdown;
  return typeof value === "string" ? value : "";
};
const kindOf = (row: RecordRow) => row.kind === "node" && row.payload.type === "note"
  ? object(row.payload.style)?.type : null;
const isOrdinary = (row: RecordRow) => ["text", "rectangle"].includes(String(kindOf(row)));
const configTitle = "DIM0 Community Page";
const fields = ["title", "text"] as const;

function bounds(row: RecordRow) {
  const props = object(row.payload.properties);
  const position = object(object(props?.nodePosition)?.position);
  const size = object(object(props?.nodeSize)?.size);
  const x = position?.x, y = position?.y, w = size?.width, h = size?.height;
  if (typeof x !== "number" || typeof y !== "number" || typeof w !== "number" ||
      typeof h !== "number" || w <= 0 || h <= 0 || ![x, y, w, h, x + w, y + h].every(Number.isFinite)) return null;
  return { x, y, w, h };
}

function readConfig(source: string) {
  if (source.length > 16_000) return null;
  try {
    const value = object(JSON.parse(source));
    if (!value || Object.keys(value).length !== 3 || value.template !== "chronicle" ||
        typeof value.frameId !== "string" || !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(value.frameId) ||
        typeof value.timeZone !== "string" || value.timeZone.length > 120 ||
        !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(value.timeZone)) return null;
    new Intl.DateTimeFormat("en", { timeZone: value.timeZone });
    return { frameId: value.frameId, timeZone: value.timeZone };
  } catch {
    return null;
  }
}

/** Called only with the snapshot authorized in the server transaction for this account.
 * Read-only view projection is not a new board ACL. Never use an account from query input. */
export function projectPrivateChronicle(snapshot: Snapshot, scope: Scope) {
  if (snapshot.board_id !== scope.boardId || snapshot.visibility !== "private" || snapshot.public_read !== false ||
      !["owner", "member", "viewer"].includes(snapshot.role)) {
    return { status: 403 as const, body: { error: "CHRONICLE_ACCESS_DENIED" } };
  }
  const inScope = snapshot.entities.filter(row =>
    row.boardId === scope.boardId && row.payload.graphUid === scope.boardId &&
    row.payload.id === row.id && (row.payload.parentId ?? null) === scope.layerId &&
    !Object.hasOwn(row.payload, "sheetParentId") && Number.isSafeInteger(row.version) && row.version > 0);
  const configs = inScope.filter(row => isOrdinary(row) && markdown(row.payload.label).trim() === configTitle);
  const configRow = configs.length === 1 ? configs[0] : undefined;
  const config = configRow && readConfig(markdown(configRow.payload.content));
  if (!config || !configRow) return unavailable();

  const frames = inScope.filter(row => row.id === config.frameId);
  const frameRow = frames.length === 1 ? frames[0] : undefined;
  const frame = frameRow && kindOf(frameRow) === "slide" ? bounds(frameRow) : null;
  if (!frame) return unavailable();
  const candidates = inScope.filter(row => {
    if (row.id === configRow.id || !isOrdinary(row)) return false;
    const rect = bounds(row);
    if (!rect) return false;
    const x = rect.x + rect.w / 2, y = rect.y + rect.h / 2;
    return x >= frame.x && x < frame.x + frame.w && y >= frame.y && y < frame.y + frame.h;
  });
  if (candidates.length > 2000) return unavailable();
  const selected = candidates.map(({ id }) => ({ id, fields }));
  const versions = new Map(candidates.map(({ id, version }) => [id, version]));
  const viewScope = { ...scope, viewId: configRow.id };
  const dto = projectParticipantView(
    { scope: viewScope, allowed: selected },
    { scope: viewScope, revision: configRow.version, records: candidates },
    selected,
  );
  if (!dto) return unavailable();
  return { status: 200 as const, body: {
    viewId: dto.viewId,
    revision: dto.revision,
    timeZone: config.timeZone,
    rows: dto.rows.map(({ id, fields }) => ({ id, version: versions.get(id)!, fields })),
  }};
}
