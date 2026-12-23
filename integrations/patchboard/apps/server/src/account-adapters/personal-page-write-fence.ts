/**
 * Server-only Page reservation on the SAME SQL drain checked by OAuth Disconnect.
 * No MCP route, provider, Page grant store or cross-database commit is introduced.
 */
import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { fingerprintInput, parseCommand, readPageSaveStaleBeforeStage, type Receipt } from "../page-private-contract.ts";
import type { createPageAttemptWitnessSave } from "./personal-page-attempt-witness.ts";
import type { PageBinding } from "../personal-page-jazz-storage.ts";
import { deletionFenced } from "./account-deletion-fence.ts";

const SCOPE = "page:personalize";
const TOOL = "page-personalize-save";
type Grant = Readonly<{
  grantId:string; subjectId:string; clientId:string; resource:string; grantVersion:number;
  expiresAtMs:number; tokenScopes:readonly string[]; binding:PageBinding;
}>;
type Command = ReturnType<typeof parseCommand>;
type ClaimAuthority=Parameters<typeof createPageAttemptWitnessSave>[0];
type VerifiedOriginalLease=Parameters<ClaimAuthority["claimOnce"]>[0];
type NativeAttempt=Readonly<{
  original:VerifiedOriginalLease;
  claimInStore(authorityStoreId:string):ClaimAuthority;
}>;
/** Internal trusted code may throw only after the actual callback aborted
 * BEFORE any native business or witness mutation could be staged. */
export class PageSaveNotSubmitted extends Error {
  constructor(){super("PAGE_SAVE_NOT_SUBMITTED");this.name="PageSaveNotSubmitted";}
}
type Host = Readonly<{
  resource:string;
  /** Read the committed immutable Page-grant binding under this SQLite lock.
   * Check exact subject/account, client, board/layer/Page, membership and lifetime.
   * Never derive a binding from requested Page/body or the current lifetime alone. */
  matchesOriginalGrantLocked(grant:Grant):boolean;
  /** Production implementation uses instanceof the pinned Jazz
   * PersistedWriteRejectedError. Never match message strings, timeouts or auth errors. */
  isDefinitiveJazzRejection(error:unknown):boolean;
}>;
export type PageReservationOutcome =
  | {kind:"denied"}
  | {kind:"unknown"}
  | {kind:"rejected";leaseReleased:boolean}
  | {kind:"committed";receipt:Receipt;leaseReleased:boolean};
type IdRow = {scope:string;resources:string};
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const entity = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const str = (v:unknown):v is string => typeof v==="string" && v.length>0;
const bindingKeys=["accountId","boardId","layerId","pageId","membershipEpoch","lifetimeId"] as const;
const matches=(a:PageBinding,b:PageBinding)=>bindingKeys.every(k=>a[k]===b[k]);
const tokens=(v:unknown):v is string[]=> Array.isArray(v) && v.every(str);
const strict=(v:readonly string[])=>new Set(v).size===v.length && v.includes(SCOPE) &&
  v.every(scope=>scope===SCOPE || scope==="offline_access");
function parse(v:string):unknown{try{return JSON.parse(v);}catch{return null;}}
function valid(grant:Grant){
  const b=grant.binding;
  return [grant.grantId,grant.subjectId,grant.clientId,grant.resource].every(str) &&
    Number.isSafeInteger(grant.grantVersion) && grant.grantVersion>=1 &&
    Number.isSafeInteger(grant.expiresAtMs) && tokens(grant.tokenScopes) && strict(grant.tokenScopes) &&
    [b.accountId,b.boardId,b.lifetimeId,b.membershipEpoch].every(v=>str(v)&&uuid.test(v)) &&
    str(b.pageId)&&entity.test(b.pageId) && (b.layerId===null || (str(b.layerId)&&entity.test(b.layerId)));
}
function serialized<T>(db:DatabaseSync,callback:()=>T):T {
  db.exec("BEGIN IMMEDIATE");
  try{const r=callback();db.exec("COMMIT");return r;}
  catch(error){db.exec("ROLLBACK");throw error;}
}

export function createPagePersonalizationWriteFence(
  db:DatabaseSync,host:Host,options?:{enabled?:boolean}
) {
  if(options?.enabled!==true) return undefined;
  function permitsLocked(g:Grant,lease?:string):boolean {
    if(g.resource!==host.resource || Date.now()>=g.expiresAtMs) return false;
    const match = db.prepare(`SELECT 1 FROM patchboard_oauth_grant
      WHERE id=? AND user_id=? AND client_id=? AND board_id=? AND grant_version=? AND revoked_at_ms IS NULL`)
      .get(g.grantId,g.subjectId,g.clientId,g.binding.boardId,g.grantVersion);
    if(!match) return false;
    // A granted lease predates Pending. It may settle that attempt only, never
    // authorize a new callback, read, delivery, or another write. The host
    // must supply this check solely to the single Page storage Save invocation.
    if(lease) {
      if(!db.prepare(`SELECT 1 FROM patchboard_mcp_write_lease
        WHERE id=? AND grant_id=? AND admission_id=? AND tool_name=?`).get(lease,g.grantId,lease,TOOL)) return false;
    } else if (deletionFenced(db,g.subjectId) || db.prepare(
      "SELECT 1 FROM patchboard_grant_disconnect_pending WHERE grant_id=?").get(g.grantId)) return false;
    const approvals = db.prepare(`SELECT scopes AS scope,resources FROM oauthConsent
      WHERE referenceId=? AND userId=? AND clientId=? LIMIT 2`)
      .all(g.grantId,g.subjectId,g.clientId) as IdRow[];
    if (approvals.length!==1) return false;
    const scopes=parse(approvals[0]!.scope),resources=parse(approvals[0]!.resources);
    return tokens(scopes) && strict(scopes) && g.tokenScopes.every(s=>scopes.includes(s)) &&
      tokens(resources) && resources.length===1 && resources[0]===g.resource &&
      host.matchesOriginalGrantLocked(g)===true;
  }
  return {
    /** action is trusted composition with the real storage adapter, not an RPC.
     * Its one-attempt admission callback must feed only Save's Page binding check. */
    async write(
      verified:Grant,rawCommand:unknown,
      action:(binding:PageBinding,command:Command,permit:(binding:PageBinding)=>void,attempt:NativeAttempt)=>Promise<{persisted:true;receipt:Receipt}>
    ):Promise<PageReservationOutcome>{
      if(!valid(verified)) return {kind:"denied"};
      let command:Command;
      try{command=parseCommand(rawCommand);}catch{return {kind:"denied"};}
      if(command.membershipEpoch!==verified.binding.membershipEpoch)return {kind:"denied"};
      const g = Object.freeze({...verified,tokenScopes:Object.freeze([...verified.tokenScopes]),
        binding:Object.freeze({...verified.binding})});
      const {requestId,expectedVersion}=command;
      const intent = {requestId,expectedVersion,fingerprint:createHash("sha256").update(fingerprintInput(command)).digest("hex")};
      const id=randomUUID(), openedAtMs=Date.now();
      const originalIdentity=JSON.stringify({tool:TOOL,...g.binding,...intent});
      const original:VerifiedOriginalLease=Object.freeze({
        attempt:Object.freeze({leaseId:id,grantId:g.grantId,admissionId:id,openedAtMs,
          subjectId:g.subjectId,...g.binding,...intent}),
        grant:Object.freeze({clientId:g.clientId,resource:g.resource,grantVersion:g.grantVersion}),
        tokenScopes:g.tokenScopes,expiresAtMs:g.expiresAtMs,
      });
      const admitted=serialized(db,()=>{
        if(!permitsLocked(g))return false;
        // New operation type is intentionally not recognized by the Board
        // reconciler. There is no TTL and no auto-release after worker loss.
        db.prepare(`INSERT INTO patchboard_mcp_write_lease(
          id,grant_id,admission_id,opened_at_ms,tool_name,operation_identity,verified_subject_id,verified_board_id)
          VALUES(?,?,?,?,?,?,?,?)`).run(id,g.grantId,id,openedAtMs,TOOL,originalIdentity,g.subjectId,g.binding.boardId);
        return true;
      });
      if(!admitted)return {kind:"denied"};
      let running=true, checked=false, value:Awaited<ReturnType<typeof action>>;
      let claimedIdentity:string|undefined;
      const exactAttempt=(candidate:VerifiedOriginalLease["attempt"])=>Object.keys(original.attempt).every(k=>
        candidate[k as keyof typeof candidate]===original.attempt[k as keyof typeof candidate]);
      const exactGrant=(candidate:VerifiedOriginalLease["grant"])=>candidate.clientId===original.grant.clientId &&
        candidate.resource===original.grant.resource && candidate.grantVersion===original.grant.grantVersion;
      const claimInStore=(authorityStoreId:string):ClaimAuthority=>{
        if(!authorityStoreId.trim())throw Error("PAGE_SAVE_AUTHORITY_MISSING");
        const identity=JSON.stringify({...JSON.parse(originalIdentity),nativeClaim:{
          authorityStoreId,...original.grant,
        }});
        return Object.freeze({
          authorityStoreId,
          claimOnce(v:VerifiedOriginalLease){
            if(!running||claimedIdentity||!exactAttempt(v.attempt)||!exactGrant(v.grant)||
                v.expiresAtMs!==g.expiresAtMs||v.tokenScopes.length!==g.tokenScopes.length||
                !v.tokenScopes.every(s=>g.tokenScopes.includes(s)))return null;
            const ok=serialized(db,()=>permitsLocked(g,id) && db.prepare(`UPDATE patchboard_mcp_write_lease
              SET operation_identity=? WHERE id=? AND grant_id=? AND admission_id=? AND tool_name=?
              AND verified_subject_id=? AND verified_board_id=? AND opened_at_ms=? AND operation_identity=?`)
              .run(identity,id,g.grantId,id,TOOL,g.subjectId,g.binding.boardId,openedAtMs,originalIdentity).changes===1);
            if(!ok)return null;
            claimedIdentity=identity;
            return Object.freeze({attempt:original.attempt,grant:original.grant,authorityStoreId});
          },
          correctClaim(c:Parameters<ClaimAuthority["correctClaim"]>[0]){
            return running && claimedIdentity===identity && c.authorityStoreId===authorityStoreId &&
              exactAttempt(c.attempt) && exactGrant(c.grant) && serialized(db,()=>permitsLocked(g,id) &&
                !!db.prepare(`SELECT 1 FROM patchboard_mcp_write_lease WHERE id=? AND grant_id=? AND
                  admission_id=? AND tool_name=? AND verified_subject_id=? AND verified_board_id=? AND opened_at_ms=?
                  AND operation_identity=?`).get(id,g.grantId,id,TOOL,g.subjectId,g.binding.boardId,openedAtMs,identity));
          },
        });
      };
      const release=()=>{
        try{return db.prepare(`DELETE FROM patchboard_mcp_write_lease
          WHERE id=? AND grant_id=? AND admission_id=? AND tool_name=? AND verified_subject_id=?
          AND verified_board_id=? AND opened_at_ms=? AND operation_identity=?`)
          .run(id,g.grantId,id,TOOL,g.subjectId,g.binding.boardId,openedAtMs,claimedIdentity??originalIdentity).changes===1;}
        catch{return false;}
      };
      try {
        value=await action(g.binding,command,binding=>{
          if (!running || !matches(g.binding,binding) ||
              !serialized(db,()=>permitsLocked(g,id))) throw Error("PAGE_SAVE_ADMISSION_LOST");
          checked=true;
        },Object.freeze({original,claimInStore}));
      } catch(error) {
        running=false;
        const stale=readPageSaveStaleBeforeStage(error);
        if(checked && claimedIdentity===undefined && stale && stale.membershipEpoch===g.binding.membershipEpoch &&
           stale.requestId===intent.requestId && stale.expectedVersion===intent.expectedVersion)
          return {kind:"rejected",leaseReleased:release()};
        if(checked && ((claimedIdentity!==undefined && error instanceof PageSaveNotSubmitted) ||
            (claimedIdentity===undefined && host.isDefinitiveJazzRejection(error)===true))) return {kind:"rejected",leaseReleased:release()};
        return {kind:"unknown"};
      }
      running=false;
      const r=value?.receipt;
      // Exact trusted persisted value only, not a received network ACK. Deliberately
      // fail closed if host returns a mismatched write, invented result or timeout.
      if(!checked || value?.persisted!==true || !r || r.requestId!==intent.requestId || r.membershipEpoch!==g.binding.membershipEpoch ||
          typeof r.changed!=="boolean" || r.version!==intent.expectedVersion+(r.changed?1:0))
        return {kind:"unknown"};
      return {kind:"committed",receipt:r,leaseReleased:release()};
    },
  };
}
