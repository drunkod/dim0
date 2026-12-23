/**
 * Unmounted server-side candidate. No implicit grant and no Board read/write fallback.
 * The original binding is issued by the host, never from incoming JSON. Do not expose
 * read/save directly: the host must hold its live, revocable grant through the operation
 * and recheck it before transmitting a result. A committed result is not delivery.
 */
import { createHash } from "node:crypto";
import { type Db, PersistedWriteRejectedError } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { canvasEntityIdPattern, jazzCanvasStorageId } from "./canvas-entity-service.ts";
import { uuidFromHash } from "./canvas-commit-identity.ts";
import {
  decide, fingerprintInput, isPageStaleVersion, membership, parseCommand, recordPageSaveStaleBeforeStage, sameAdmission, sameScope, snapshot,
  type Identity, type Receipt, type Snapshot,
} from "./page-private-contract.ts";

export type StorageTx = Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
export type PageBinding = Readonly<Identity & {
  layerId: string|null; lifetimeId: string; membershipEpoch: string;
}>;
type CanonicalTarget = Readonly<Identity & {layerId: string|null}>;
export type PersonalPageStorageHost = {
  resolveCanonicalPageInTransaction(tx:StorageTx, target:CanonicalTarget):Promise<Identity>;
  // Must refuse missing/wrong scope, initial membership or withdrawn grant. No async gap at emit.
  checkOriginalGrant(binding:PageBinding, purpose:"page:personalize"):void;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function pin(grant: PageBinding): PageBinding {
  const {accountId,boardId,layerId,pageId,lifetimeId,membershipEpoch}=grant;
  if (![accountId,boardId,lifetimeId,membershipEpoch].every(id => typeof id==="string" && uuid.test(id)) ||
    typeof pageId!=="string" || !canvasEntityIdPattern.test(pageId) ||
    !(layerId===null || (typeof layerId==="string" && canvasEntityIdPattern.test(layerId))))
    throw Error("PAGE_BINDING_INVALID");
  return Object.freeze({accountId,boardId,layerId,pageId,lifetimeId,membershipEpoch});
}
// Stable key shared by the private watcher; new membership and new Page each get a fresh row.
// Include the epoch even for settings: a notification for an earlier member may never wake a rejoin.
export const personalSettingsId = (p:PageBinding) =>
  uuidFromHash("dim0:private-page-rules:lifetime:v1",p.accountId,p.boardId,p.pageId,p.lifetimeId,p.membershipEpoch);
const receiptId=(p:PageBinding,id:string) =>
  uuidFromHash("dim0:private-page-receipt:lifetime:v1",p.accountId,p.boardId,p.pageId,p.lifetimeId,p.membershipEpoch,id);
const identity=(p:PageBinding):Identity=>({accountId:p.accountId,boardId:p.boardId,pageId:p.pageId});
async function authorize(tx:StorageTx,p:PageBinding,h:PersonalPageStorageHost) {
  h.checkOriginalGrant(p,"page:personalize");
  const board=await tx.one(app.boards.where({id:p.boardId}));
  if (!board || board.ownerId===p.accountId ||
    await tx.one(app.boardDeletionReceipts.where({id:p.boardId}))) throw Error("PAGE_MEMBERSHIP_UNAVAILABLE");
  const m=await tx.one(app.boardMembers.where({id:p.membershipEpoch,boardId:p.boardId,userId:p.accountId}));
  if (!m || membership(m).membershipEpoch!==p.membershipEpoch) throw Error("PAGE_MEMBERSHIP_CHANGED");
  const canon=await h.resolveCanonicalPageInTransaction(tx,{...identity(p),layerId:p.layerId});
  if (!sameScope(canon,p)) throw Error("PAGE_SCOPE_MISMATCH");
  // Only the sidecar link uses the Jazz row ID; never normalize the saved Page/grant identity.
  const configEntityId=jazzCanvasStorageId(canon.pageId);
  const active=await tx.all(app.pageConfigLifetimes.where({boardId:p.boardId,configEntityId,active:true}));
  if (active.length!==1 || active[0]!.boardId!==p.boardId || active[0]!.configEntityId!==configEntityId ||
    !active[0]!.active || active[0]!.lifetimeId!==p.lifetimeId) throw Error("PAGE_LIFETIME_CHANGED");
  h.checkOriginalGrant(p,"page:personalize");
  return membership(m);
}
function assertPrivateRow(row:(Identity & {membershipEpoch:string;lifetimeId:string})|null|undefined,p:PageBinding){
  if (row && (!sameScope(row,p) || row.lifetimeId!==p.lifetimeId || row.membershipEpoch!==p.membershipEpoch))
    throw Error("PAGE_SCOPE_MISMATCH");
}
/**
 * Server-only write stage: use the caller's existing serializable transaction.
 * Pre-mutation failure is recorded only before the first business mutation
 * and before a witness is staged. No native submission/recovery is implied.
 */
export async function stagePersonalPageSave(
  tx:StorageTx,p:PageBinding,command:ReturnType<typeof parseCommand>,host:PersonalPageStorageHost,
  onUnsubmitted?:(error:unknown,staleVersion:boolean)=>void,
) {
  const digest=createHash("sha256").update(fingerprintInput(command)).digest("hex");
  const id=personalSettingsId(p),rid=receiptId(p,command.requestId);
  let row: Awaited<ReturnType<typeof readPageSettings>> | undefined;
  let result: ReturnType<typeof decide>;
  let staleVersion=false;
  try {
    await authorize(tx,p,host);
    row=await readPageSettings(tx,id);
    const prior=await tx.one(app.pagePersonalReceipts.where({id:rid}));
    assertPrivateRow(row,p); assertPrivateRow(prior,p);
    const before=snapshot(row,p,p.membershipEpoch);
    try { result=decide(before,command,p,digest,prior); }
    catch(error) {
      staleVersion=isPageStaleVersion(error);
      throw error;
    }
    host.checkOriginalGrant(p,"page:personalize");
  } catch(error) {
    onUnsubmitted?.(error,staleVersion);
    throw error;
  }
  if(!result.replay){
    if(result.receipt.changed){
      const data={version:result.snapshot.version,...result.snapshot.rules};
      if(row) tx.update(app.pagePersonalSettings,id,data);
      else tx.insert(app.pagePersonalSettings,{...identity(p),lifetimeId:p.lifetimeId,
        membershipEpoch:p.membershipEpoch,...data},{id});
    }
    tx.insert(app.pagePersonalReceipts,{...identity(p),lifetimeId:p.lifetimeId,
      ...result.receipt,fingerprint:digest},{id:rid});
  }
  return {receipt:result.receipt,replay:result.replay};
}
const readPageSettings=(tx:StorageTx,id:string)=>tx.one(app.pagePersonalSettings.where({id}));

export function createPersonalPageJazzStorage(db:Db,host:PersonalPageStorageHost,options?:{enabled?:boolean}) {
  if(options?.enabled!==true) return undefined;
  return {
    async read(original:PageBinding):Promise<Snapshot> {
      const p=pin(original);
      const txr=await db.serializableTransaction(async tx=>{
        const basis=await authorize(tx,p,host);
        const row=await tx.one(app.pagePersonalSettings.where({id:personalSettingsId(p)}));
        assertPrivateRow(row,p);
        host.checkOriginalGrant(p,"page:personalize");
        return {basis,result:snapshot(row,p,p.membershipEpoch)};
      });
      await txr.wait({timeoutMs:10000});
      const fresh=await db.serializableTransaction(tx=>authorize(tx,p,host));
      await fresh.wait({timeoutMs:10000});
      if(!sameAdmission(txr.value.basis,fresh.value)) throw Error("PAGE_ROLE_CHANGED");
      host.checkOriginalGrant(p,"page:personalize");
      return txr.value.result; // server-only snapshot; not a subscription payload
    },
    async save(original:PageBinding,raw:unknown):Promise<{persisted:true;receipt:Receipt}> {
      const p=pin(original), command=parseCommand(raw);
      if(command.membershipEpoch!==p.membershipEpoch) throw Error("PAGE_MEMBERSHIP_CHANGED");
      let staged=false;
      let stale:{error:unknown}|undefined;
      const txr=await db.serializableTransaction(async tx=>{
        const result=await stagePersonalPageSave(tx,p,command,host,(error,staleVersion)=>{
          if(staleVersion) stale={error};
        });
        staged=true;
        return result.receipt;
      }).catch((error:unknown)=>{
        // Carry only this callback's exact typed decide rejection and only
        // before any mutation was staged. Preserve the raw rejection contract;
        // the Page fence, not storage callers generally, consumes the proof.
        if(!staged && stale && stale.error===error) recordPageSaveStaleBeforeStage(error,command);
        if(!staged || error instanceof PersistedWriteRejectedError) throw error;
        throw new Error("PAGE_COMMIT_OUTCOME_UNKNOWN",{cause:error});
      });
      try { await txr.wait({timeoutMs:10000}); }
      catch(error) {
        // Only a definitive rejection may be reported as rejected. No automatic replay.
        if(error instanceof PersistedWriteRejectedError) throw error;
        throw new Error("PAGE_COMMIT_OUTCOME_UNKNOWN",{cause:error});
      }
      // This PRIVATE value records a confirmed commit. A later denial suppresses the
      // external reply, it must never be treated as evidence of rollback.
      return {persisted:true,receipt:txr.value};
    },
  };
}
