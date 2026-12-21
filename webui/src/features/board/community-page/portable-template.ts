import { isScheduleTimeZone } from "./schedule"
import { isEntityId, parseBlocks } from "./view-registry"

type Field = "title" | "text"
type FrameView = "catalog" | "performance-queue"
export type PortableTemplate =
  | { version: 1; template: "cards"; blocks: { slot: string; fields: Field[] }[] }
  | { version: 1; template: FrameView; slot: "frame" }
  | { version: 1; template: "schedule" | "chronicle"; slot: "frame"; timeZone: string }

function plain(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return null
  return Reflect.ownKeys(value).every(key => {
    const d = Object.getOwnPropertyDescriptor(value, key)
    return typeof key === "string" && d?.enumerable === true && Object.hasOwn(d, "value")
  }) ? value as Record<string, unknown> : null
}

function exact(value: Record<string, unknown>, ...keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function dense(value: unknown, limit: number): value is unknown[] {
  return Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype &&
    value.length > 0 && value.length <= limit && Reflect.ownKeys(value).length === value.length + 1 &&
    Array.from({ length: value.length }, (_, i) => Object.getOwnPropertyDescriptor(value, i))
      .every(d => d?.enumerable === true && Object.hasOwn(d, "value"))
}

/** Only presentation shape crosses boards, never IDs or a source-board filter value. */
export function exportTemplate(config: unknown): PortableTemplate | null {
  const x = plain(config)
  if (!x) return null
  if (x.template === "schedule" || x.template === "chronicle") {
    return exact(x, "template", "frameId", "timeZone") && isEntityId(x.frameId) && isScheduleTimeZone(x.timeZone)
      ? { version: 1, template: x.template, slot: "frame", timeZone: x.timeZone } : null
  }
  if (x.template === "catalog" || x.template === "performance-queue") {
    const keys = x.template === "catalog" && Object.hasOwn(x, "prefix") && typeof x.prefix === "string"
      ? ["template", "frameId", "prefix"] : ["template", "frameId"]
    return exact(x, ...keys) && isEntityId(x.frameId)
      ? { version: 1, template: x.template, slot: "frame" } : null
  }
  if (!(exact(x, "blocks") || (exact(x, "template", "blocks") && x.template === "cards"))) return null
  if (!dense(x.blocks, 12) || !x.blocks.every(block => {
    const b = plain(block)
    return b && dense(b.fields, 2)
  })) return null
  const refs = parseBlocks(x.blocks)
  if (!refs) return null
  const slots = new Map<string, string>()
  return { version: 1, template: "cards", blocks: refs.map(ref => {
    if (!slots.has(ref.entityId)) slots.set(ref.entityId, "note-" + (slots.size + 1))
    return { slot: slots.get(ref.entityId)!, fields: [...ref.fields] }
  }) }
}

/** Candidate IDs must be chosen by the authorized host in the destination scope. No writes. */
export function bindTemplate(document: unknown, choices: Readonly<Record<string, string>>) {
  const x = plain(document), bound = plain(choices)
  if (!x || x.version !== 1 || !bound) return null
  if (x.template === "schedule" || x.template === "chronicle") {
    return exact(x, "version", "template", "slot", "timeZone") && x.slot === "frame" &&
      isScheduleTimeZone(x.timeZone) && exact(bound, "frame") && isEntityId(bound.frame)
      ? { template: x.template, frameId: bound.frame, timeZone: x.timeZone } : null
  }
  if (x.template === "catalog" || x.template === "performance-queue") {
    if (!exact(x, "version", "template", "slot") || x.slot !== "frame" ||
        !exact(bound, "frame") || !isEntityId(bound.frame)) return null
    return { template: x.template, frameId: bound.frame }
  }
  if (x.template !== "cards" || !exact(x, "version", "template", "blocks") || !dense(x.blocks, 12)) return null
  const slots = new Set<string>()
  const blocks = []
  for (const [i, block] of x.blocks.entries()) {
    const b = plain(block)
    if (!b || !exact(b, "slot", "fields") || typeof b.slot !== "string" || !dense(b.fields, 2)) return null
    if (!slots.has(b.slot) && b.slot !== "note-" + (slots.size + 1)) return null
    slots.add(b.slot)
    blocks.push({ blockId: "block-" + (i + 1), entityId: Object.hasOwn(bound, b.slot) ? bound[b.slot] : null, fields: b.fields })
  }
  if (!exact(bound, ...slots)) return null
  const refs = parseBlocks(blocks)
  return refs ? { blocks: refs.map(ref => ({ ...ref, fields: [...ref.fields] })) } : null
}
