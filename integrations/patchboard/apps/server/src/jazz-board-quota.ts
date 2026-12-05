import {PersistedWriteRejectedError,type Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {effectiveJazzBilling,jazzBillingEnabled,ownedBoardLimit,readBillingRow} from "./jazz-billing.ts";

type Tx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
export class JazzBoardQuotaReached extends Error{
  constructor(){super("SYNCED_BOARD_LIMIT_REACHED");this.name="JazzBoardQuotaReached"}
}

/** Called only inside the same transaction that creates a new owned board.
 * Existing adoption receipt replay must return before this gate. A stable
 * account-keyed row is written so concurrent creates/adopts conflict even
 * when both initially observe four boards; do not rely on an unlocked count. */
export async function assertNewOwnedBoardWithinQuota(tx:Tx,accountId:string,env:Record<string,string|undefined>=process.env,now=Date.now()){
  if(!jazzBillingEnabled(env))return;
  const row=await readBillingRow(tx,accountId);
  const limit=ownedBoardLimit(effectiveJazzBilling(row,true,now).plan,true);
  if(limit===null)return;
  const owned=await tx.all(app.boards.where({ownerId:accountId}));
  if(owned.length>=limit)throw new JazzBoardQuotaReached();
  if(row){
    if(!Number.isSafeInteger(row.boardQuotaVersion)||row.boardQuotaVersion>=2147483647)throw Error("BILLING_QUOTA_VERSION_EXHAUSTED");
    tx.update(app.accountBillingStates,accountId,{boardQuotaVersion:row.boardQuotaVersion+1});
  }else{
    tx.insert(app.accountBillingStates,{accountId,plan:"free",status:"active",boardQuotaVersion:1},{id:accountId});
  }
}
export async function createPrivateBoardWithEntitlement(db:Db,accountId:string,title:string,titleOrigin:"default"|"user",env:Record<string,string|undefined>=process.env,attempt=0):Promise<{board_id:string;title:string}>{
  // Preserve the original OSS behavior and don't create billing rows in it.
  if(!jazzBillingEnabled(env)){
    const result=db.insert(app.boards,{title,ownerId:accountId,titleOrigin});
    await result.wait({tier:"global",timeoutMs:10000});
    return {board_id:result.value.id,title};
  }
  const result=await db.serializableTransaction(async tx=>{
    await assertNewOwnedBoardWithinQuota(tx,accountId,env);
    const board=tx.insert(app.boards,{title,ownerId:accountId,titleOrigin});
    return {board_id:board.id,title};
  });
  try{await result.wait({timeoutMs:10000});return result.value}
  catch(error){
    if(error instanceof PersistedWriteRejectedError&&["serialization_conflict","transaction_conflict"].includes(error.code)&&attempt<2)
      return createPrivateBoardWithEntitlement(db,accountId,title,titleOrigin,env,attempt+1);
    // Never retry an unknown commit outcome with a new board ID.
    throw error;
  }
}
