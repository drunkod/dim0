import {z} from "zod";
import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {canvasEntityIdPattern,jazzCanvasStorageId,isCanvasSheet,projectCanvasEntity,CanvasHierarchyConflict,type CanvasEntity} from "./canvas-entity-service.ts";

/** Parent-first, exact original payload IDs and versions; only the two-level
 * offline leaf slice is supported. Canonical alias duplicates are invalid. */
export const sheetPatchAncestrySchema=z.array(z.object({
  id:z.string().regex(canvasEntityIdPattern),version:z.number().int().min(1).max(Number.MAX_SAFE_INTEGER-1),
}).strict()).length(2).refine(path=>path.length===2&&path.every(a=>canvasEntityIdPattern.test(a.id))&&
  jazzCanvasStorageId(path[0]!.id)!==jazzCanvasStorageId(path[1]!.id),"Invalid or duplicate Sheet ancestor");
export type SheetPatchAncestry=ReadonlyArray<Readonly<z.infer<typeof sheetPatchAncestrySchema>[number]>>;

const assetRef=/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i;
const pageDirective=/(?:^|\n)[ \t]*:::page\b/;
export function validGuardedSheetBody(markdown:string):boolean{
  return typeof markdown==="string"&&markdown.length<=16000&&!assetRef.test(markdown)&&!pageDirective.test(markdown);
}

/** Transaction-only read fence; caller has checked access and exact receipt
 * before calling. Reject a changed ancestor even if the leaf version is
 * unchanged. All reads are from the same serializable write transaction. */
export async function assertSheetPatchAncestry(tx:Pick<Db,"one"|"all">,boardId:string,leaf:CanvasEntity,path:SheetPatchAncestry):Promise<void>{
  const fail=():never=>{throw new CanvasHierarchyConflict("SHEET_ANCESTRY_CHANGED")};
  const sheet=(row:CanvasEntity)=>isCanvasSheet(row.kind,row.payload)&&row.boardId===boardId&&
    row.payload.id===row.id&&row.payload.graphUid===boardId&&row.payload.version===row.version&&
    Number.isSafeInteger(row.version)&&row.version>0&&row.version<Number.MAX_SAFE_INTEGER&&
    (()=>{const style=row.payload.style;return !!style&&typeof style==="object"&&!Array.isArray(style)&&
      (style.groupIds===undefined||Array.isArray(style.groupIds)&&style.groupIds.length===0)})();
  if(!sheet(leaf)||Object.hasOwn(leaf.payload,"parentId")||leaf.payload.sheetParentId!==path[0]!.id||
    assetRef.test(JSON.stringify(leaf.payload)))return fail();
  const content=leaf.payload.content;
  if(content!==undefined&&(!content||typeof content!=="object"||Array.isArray(content)||
    (Object.keys(content).length!==0&&(typeof content.markdown!=="string"||!validGuardedSheetBody(content.markdown)))))return fail();
  for(let i=0;i<path.length;i++){
    const expected=path[i]!;
    const row=await tx.one(app.canvasEntities.where({id:jazzCanvasStorageId(expected.id),deleted:false}));
    if(!row||row.boardId!==boardId||row.version!==expected.version)return fail();
    const actual=projectCanvasEntity(row);
    if(actual.id!==expected.id||!sheet(actual))return fail();
    if(i===0){
      if(Object.hasOwn(actual.payload,"parentId")||actual.payload.sheetParentId!==path[1]!.id)return fail();
    }else if(Object.hasOwn(actual.payload,"sheetParentId")||actual.payload.parentId!=null)return fail();
  }
  // Leaf-only permission must hold at dispatch too: a concurrent child
  // creation can change eligibility without changing the existing leaf.
  const key=jazzCanvasStorageId(leaf.id);
  for(const row of await tx.all(app.canvasEntities.where({boardId,deleted:false}))){
    const parent=projectCanvasEntity(row).payload.sheetParentId;
    if(typeof parent==="string"&&canvasEntityIdPattern.test(parent)&&jazzCanvasStorageId(parent)===key)return fail();
  }
}
