import { z } from "zod";
import type { Db, JsonValue } from "jazz-tools";
import { canvasEntityIdPattern, checkAccess, isCanvasFolder, jazzCanvasStorageId, listCanvasEntities, resolveCanvasFolderPath } from "./canvas-entity-service.ts";

const entityId = z.string().regex(canvasEntityIdPattern);
export const navigateFolderInput = z.object({
  target: z.union([z.literal("root"), z.literal("up"), entityId]),
  current_folder: entityId.nullable().optional(),
}).strict();

const title = (field: JsonValue | undefined) =>
  field && typeof field === "object" && !Array.isArray(field) && typeof field.markdown === "string" ? field.markdown : "";

/** Resolve a caller-local destination and list its committed children; no global cursor. */
export async function navigateCanvasFolder(db: Db, boardId: string, actorId: string, input: z.infer<typeof navigateFolderInput>) {
  await checkAccess(db, boardId, actorId, false);
  const path = await resolveCanvasFolderPath(db, boardId,
    input.target === "root" ? null : input.target === "up" ? input.current_folder ?? null : input.target);
  if (input.target === "up") path.pop();
  const folderId = path.at(-1)?.id ?? null;
  const folderKey = folderId === null ? null : jazzCanvasStorageId(folderId);
  const rows = await listCanvasEntities(db, boardId, actorId);
  const childCounts = new Map<string | null, number>();
  const selected: typeof rows = [];
  for (const entity of rows) {
    // Sheets belong to the off-scene page tree, even when they have no parentId.
    if (Object.hasOwn(entity.payload, "sheetParentId")) continue;
    const rawParent = entity.payload.parentId;
    let parentKey: string | null;
    if (rawParent == null) parentKey = null;
    else {
      if (typeof rawParent !== "string" || !canvasEntityIdPattern.test(rawParent)) continue;
      parentKey = jazzCanvasStorageId(rawParent);
    }
    childCounts.set(parentKey, (childCounts.get(parentKey) ?? 0) + 1);
    if (parentKey === folderKey) selected.push(entity);
  }
  const children = selected.map(entity => {
    const style = entity.payload.style;
    return { id: entity.id, kind: entity.kind, version: entity.version,
      type: style && typeof style === "object" && !Array.isArray(style) ? style.type ?? null : null,
      title: title(entity.payload.label),
      ...(isCanvasFolder(entity.kind, entity.payload)
        ? { child_count: childCounts.get(jazzCanvasStorageId(entity.id)) ?? 0 } : {}) };
  }).sort((a, b) => a.id.localeCompare(b.id));
  await checkAccess(db, boardId, actorId, false);
  return { folder_id: folderId, parent_id: path.at(-2)?.id ?? null,
    breadcrumb: path.map(entity => ({ id: entity.id, title: title(entity.payload.label) })),
    child_count: children.length, children };
}
