import type {JazzCanvasRecord} from "@/features/board/jazz/jazz-canvas-api"
import {jazzQuotaNodeType,type JazzQuotaNodeType} from "../../../../../integrations/patchboard/packages/jazz-schema/document-plan-limit"

export type JazzQuotaCounts=Record<JazzQuotaNodeType,number>
export const emptyJazzQuotaCounts=():JazzQuotaCounts=>({document:0,applet:0,"mini-app":0,"code-sandbox":0})

/** The scene is only the active layer. Add canonical live nodes outside
 * that layer to its optimistic count; never double count scene records. */
export function outsideJazzQuotaCounts(records:readonly JazzCanvasRecord[],rootId:string|null):JazzQuotaCounts{
  const result=emptyJazzQuotaCounts()
  for(const record of records){
    const type=jazzQuotaNodeType(record.kind,record.payload)
    if(type&&(Object.hasOwn(record.payload,"sheetParentId")||(record.payload.parentId??null)!==rootId))result[type]++
  }
  return result
}
