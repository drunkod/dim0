/** Shared client/server admission for a bounded folder-nested promotion tail.
 * Exactly one root folder and one existing ordinary note. Only that note's
 * Markdown can change. General structural edits and asset-bearing nested
 * snapshots still use the existing (unsupported) paths.
 */
type Payload = Record<string, unknown>
type Entry = { kind: "node" | "link"; payload: Payload }
type Previous = Entry & { version: number }

const object = (value: unknown): Payload =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Payload : {}
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) :
  value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,canonical(v)])) : value
const stable = (value: unknown) => JSON.stringify(canonical(value))
const normalize = (payload: Payload) => ({...payload,version:1})
const stripBody = (payload: Payload) => {
  const next: Payload = normalize(payload)
  const content = {...object(next.content)}
  delete content.markdown
  if(Object.keys(content).length)next.content=content
  else delete next.content
  return next
}
const hasAsset = (payload: Payload) => /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(payload))
const style = (payload: Payload) => object(payload.style)
const ordinary = (row: Entry) => row.kind==="node" && row.payload.type==="note" &&
  ["rectangle","ellipse","diamond","text","sticky","note","sheet"].includes(String(style(row.payload).type)) &&
  !Object.hasOwn(row.payload,"sheetParentId") &&
  !(Array.isArray(style(row.payload).groupIds) && (style(row.payload).groupIds as unknown[]).length) &&
  !hasAsset(row.payload)
const invalid = (): never => { throw new Error("Only one existing folder-nested note Markdown edit is supported by this reconciliation slice") }

export function folderNestedAdoptionTailId(
  initial: readonly Entry[], previous: readonly Previous[], desired: readonly Entry[], allowUnchanged=false,
): string {
  if(initial.length!==2||previous.length!==2||desired.length!==2)return invalid()
  const folder=initial.find(row=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"&&
    row.payload.parentId==null&&!Object.hasOwn(row.payload,"sheetParentId")&&!hasAsset(row.payload)&&
    !(Array.isArray(style(row.payload).groupIds)&&(style(row.payload).groupIds as unknown[]).length))
  if(!folder||typeof folder.payload.id!=="string")return invalid()
  const child=initial.find(row=>row!==folder)
  if(!child||!ordinary(child)||typeof child.payload.id!=="string"||child.payload.id===folder.payload.id||
    child.payload.parentId!==folder.payload.id)return invalid()
  const find=(rows:readonly Entry[],id:unknown)=>rows.find(row=>row.payload.id===id)
  const beforeFolder=previous.find(row=>row.payload.id===folder.payload.id),nextFolder=find(desired,folder.payload.id)
  const beforeChild=previous.find(row=>row.payload.id===child.payload.id),nextChild=find(desired,child.payload.id)
  if(!beforeFolder||!nextFolder||!beforeChild||!nextChild||beforeFolder.kind!=="node"||nextFolder.kind!=="node"||
    beforeFolder.version!==1||beforeFolder.payload.version!==1||
    stable(normalize(beforeFolder.payload))!==stable(normalize(folder.payload))||
    stable(normalize(nextFolder.payload))!==stable(normalize(folder.payload)))return invalid()
  if(!ordinary(beforeChild)||!ordinary(nextChild)||!Number.isSafeInteger(beforeChild.version)||beforeChild.version<1||
    beforeChild.payload.version!==beforeChild.version||
    stable(stripBody(child.payload))!==stable(stripBody(beforeChild.payload))||
    stable(stripBody(beforeChild.payload))!==stable(stripBody(nextChild.payload)))return invalid()
  const body=object(nextChild.payload.content).markdown
  if(typeof object(child.payload.content).markdown!=="string"||typeof object(beforeChild.payload.content).markdown!=="string"||typeof body!=="string"||(!allowUnchanged&&body===object(beforeChild.payload.content).markdown)||body.length>16000)return invalid()
  return child.payload.id
}
