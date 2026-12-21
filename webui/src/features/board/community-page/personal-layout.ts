import type { CommunityPageModel } from "./model"

export type PersonalScope = { accountId: string; boardId: string; rootId: string | null }
export type PersonalLayout = { order?: "default" | "reverse"; hideDetails?: boolean }

function storageKey(scope: PersonalScope): string | null {
  if (!scope.accountId.trim() || !scope.boardId.trim() ||
      (scope.rootId !== null && !scope.rootId.trim())) return null
  return "dim0:community-layout:v1:" + JSON.stringify([scope.accountId, scope.boardId, scope.rootId])
}

function normalize(value: unknown): PersonalLayout {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const record = value as Record<string, unknown>
  const layout: PersonalLayout = {}
  if (Object.hasOwn(record, "order") && (record.order === "default" || record.order === "reverse")) layout.order = record.order
  if (Object.hasOwn(record, "hideDetails") && typeof record.hideDetails === "boolean") layout.hideDetails = record.hideDetails
  return layout
}

export function loadPersonalLayout(scope: PersonalScope, storage?: Pick<Storage, "getItem">): PersonalLayout {
  try {
    const key = storageKey(scope)
    if (!key) return {}
    const value = (storage ?? globalThis.localStorage)?.getItem(key)
    return value ? normalize(JSON.parse(value)) : {}
  } catch {
    return {}
  }
}

export function savePersonalLayout(scope: PersonalScope, layout: PersonalLayout, storage?: Pick<Storage, "setItem">): boolean {
  try {
    const key = storageKey(scope)
    const target = key ? storage ?? globalThis.localStorage : undefined
    if (!key || !target) return false
    target.setItem(key, JSON.stringify(normalize(layout)))
    return true
  } catch {
    return false
  }
}

/** Full-page presentation only; never use this to scope access or compute the shared preview. */
export function applyPersonalLayout(model: CommunityPageModel, layout: PersonalLayout): CommunityPageModel {
  const { order, hideDetails } = normalize(layout)
  if (order !== "reverse" && !hideDetails) return model
  const blocks = model.blocks.map(block => {
    const changed = hideDetails ? { ...block, fields: block.fields.filter(field => field.name !== "text") } : { ...block }
    // Reversing the list must not draw the original directional connectors.
    if (order === "reverse" || hideDetails) delete changed.next
    return changed
  }).filter(block => !hideDetails || block.fields.length > 0)
  if (order === "reverse") blocks.reverse()
  return { ...model, blocks }
}
