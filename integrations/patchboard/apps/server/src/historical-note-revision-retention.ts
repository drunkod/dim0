import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {uuidFromHash} from "./canvas-commit-identity.ts";

type RevisionTx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];

/** Retire provenance in the transaction which clears or ages out history.
 * A deletion also drops the two original imports, not native edits or undo.
 * Never use a receipt's free-form JSON as authority to erase another row. */
export async function retireHistoricalImports(
  tx:RevisionTx, scope:{boardId:string;entityId?:string}, reason:"deleted"|"cleared"|ReadonlySet<string>,
){
  for(const entry of await tx.all(app.historicalNoteRevisionImports.where(scope))){
    if(typeof reason!=="string"){
      if(entry.state!=="applied")continue;
      const {revisionIds,provenance}=entry;
      if(Array.isArray(revisionIds)&&Array.isArray(provenance)&&revisionIds.length===provenance.length){
        const keep=revisionIds.map(id=>typeof id==="string"&&!reason.has(id));
        if(keep.every(Boolean))continue;
        if(keep.some(Boolean)){
          tx.update(app.historicalNoteRevisionImports,entry.id,{
            revisionIds:revisionIds.filter((_,i)=>keep[i]),provenance:provenance.filter((_,i)=>keep[i]),
          });
          continue;
        }
      }
    }else if(reason==="deleted"&&entry.state==="applied"){
      // Only applied import rows can own sequence 1/2. Keep later edits
      // and the live note's ordinary deletion snapshot available for undo.
      const {boardId,entityId}=entry;
      for(const sequence of [1,2]){
        const id=uuidFromHash("dim0:note-revision:v1",boardId,entityId,String(sequence));
        const row=await tx.one(app.canvasNoteRevisions.where({id}));
        if(row?.boardId===boardId&&row.entityId===entityId&&row.sequence===sequence)
          tx.delete(app.canvasNoteRevisions,id);
      }
    }
    tx.delete(app.historicalNoteRevisionImports,entry.id);
  }
}
