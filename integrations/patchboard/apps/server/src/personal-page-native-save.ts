/** Native Page Save composition. Unmounted; no provider, route, or delivery. */
import type { Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { createPageAttemptWitnessSave } from "./account-adapters/personal-page-attempt-witness.ts";
import { PageSaveNotSubmitted, type createPagePersonalizationWriteFence } from "./account-adapters/personal-page-write-fence.ts";
import { stagePersonalPageSave, type StorageTx, type PersonalPageStorageHost } from "./personal-page-jazz-storage.ts";

type Fence=NonNullable<ReturnType<typeof createPagePersonalizationWriteFence>>;
type Grant=Parameters<Fence["write"]>[0];

/** The verified server caller must bind the PRIVATE authoritative Db/store ID,
 * canonical Page resolver and existing Page-only SQLite fence to the same host.
 * No generated schema/key missing upgrade is tolerated. An outcome is a private
 * storage result, never permission to reply across a withdrawn binding. */
export function createNativePersonalPageSave(
  db:Db, fence:Fence, host:Pick<PersonalPageStorageHost,"resolveCanonicalPageInTransaction">,
  options?:Readonly<{enabled?:boolean; authorityStoreId:string}>,
) {
  if(options?.enabled!==true || !options.authorityStoreId.trim())return undefined;
  const storeId=options.authorityStoreId;
  return (g:Grant,raw:unknown)=>fence.write(g,raw,async(binding,command,permit,attempt)=>{
    let provedBeforeMutation=false;
    const run=createPageAttemptWitnessSave<StorageTx>(attempt.claimInStore(storeId),{
      serializable:run=>db.serializableTransaction(run),
      async readWitness(tx,leaseId){
        const row=await tx.one(app.pagePersonalSaveAttempts.where({id:leaseId}));
        return row ? {...row,layerId:row.layerId??null} : null;
      },
      stagePageSave(tx,_claim,cmd){
        return stagePersonalPageSave(tx,binding,cmd,{
          resolveCanonicalPageInTransaction:host.resolveCanonicalPageInTransaction,
          checkOriginalGrant(p){permit(p);},
        },()=>{provedBeforeMutation=true;});
      },
      stageNewWitness(tx,witness){
        const {id,layerId,...row}=witness;
        tx.insert(app.pagePersonalSaveAttempts,layerId===null?row:{...row,layerId},{id});
      },
    },{enabled:true});
    const result=await run?.(attempt.original,command);
    if(result?.kind==="confirmed") return {persisted:true,receipt:result.receipt};
    // This local flag is set only by the actual shared stage before the first
    // mutation, in the same one-shot callback. Do not map ordinary Jazz errors,
    // a timeout, revoked output, prior receipt or missing row to this class.
    if(provedBeforeMutation)throw new PageSaveNotSubmitted();
    throw Error("PAGE_SAVE_NATIVE_OUTCOME_UNKNOWN");
  });
}
