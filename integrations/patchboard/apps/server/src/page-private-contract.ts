// Pure Page wire contract: identity, board, page and recipient are never command fields.
export type Rules = Readonly<{ hideOptionalDescription: boolean; meetingPlace: "normal" | "first" }>;
export type Snapshot = Readonly<{ membershipEpoch: string; version: number; rules: Rules }>;
export type Identity = Readonly<{ accountId:string; boardId:string; pageId:string }>;
export type Membership = Readonly<{ membershipEpoch:string; roleVersion:number; role:"viewer"|"editor" }>;
export type Receipt = Readonly<{ membershipEpoch:string; requestId:string; version:number; changed:boolean }>;
export const defaults:Rules=Object.freeze({hideOptionalDescription:false,meetingPlace:"normal"});
const shape=(x:unknown,keys:readonly string[]):x is Record<string,unknown> =>
  !!x && typeof x==="object" && !Array.isArray(x) &&
  Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const sameScope=(a:Identity,b:Identity)=>
  a.accountId===b.accountId && a.boardId===b.boardId && a.pageId===b.pageId;
export function membership(row:{id:string;role:string;roleVersion:number}):Membership {
  if(!uuid.test(row.id) || !Number.isSafeInteger(row.roleVersion) || row.roleVersion<1 ||
    (row.role!=="viewer" && row.role!=="editor"))throw Error("PAGE_MEMBERSHIP_UNAVAILABLE");
  return {membershipEpoch:row.id,roleVersion:row.roleVersion,role:row.role};
}
export function sameAdmission(a:Membership,b:Membership):boolean {
  return a.membershipEpoch===b.membershipEpoch && a.roleVersion===b.roleVersion && a.role===b.role;
}
export function parseRules(x:unknown):Rules {
  if(!shape(x,["hideOptionalDescription","meetingPlace"]) || typeof x.hideOptionalDescription!=="boolean" ||
    (x.meetingPlace!=="normal" && x.meetingPlace!=="first")) throw Error("INVALID_PAGE_RULES");
  return Object.freeze({hideOptionalDescription:x.hideOptionalDescription,meetingPlace:x.meetingPlace});
}
export function parseCommand(x:unknown) {
  if(!shape(x,["membershipEpoch","expectedVersion","requestId","rules"]) || typeof x.membershipEpoch!=="string" ||
    !uuid.test(x.membershipEpoch) || typeof x.requestId!=="string" || !/^[A-Za-z0-9_-]{1,128}$/.test(x.requestId) ||
    typeof x.expectedVersion!=="number" || !Number.isSafeInteger(x.expectedVersion) ||
    x.expectedVersion<0 || x.expectedVersion>2147483647)
    throw Error("INVALID_PAGE_COMMAND");
  return Object.freeze({membershipEpoch:x.membershipEpoch,expectedVersion:x.expectedVersion,requestId:x.requestId,
    rules:parseRules(x.rules)});
}
export type Row=Readonly<Identity & Rules & {membershipEpoch:string;version:number}>;
export type ReceiptRow=Readonly<Identity & Receipt & {fingerprint:string}>;
export function snapshot(row:Row|null|undefined,scope:Identity,epoch:string):Snapshot {
  if(row && !sameScope(row,scope))throw Error("PAGE_SCOPE_MISMATCH");
  if(!row || row.membershipEpoch!==epoch)return {membershipEpoch:epoch,version:0,rules:defaults};
  if(!Number.isSafeInteger(row.version)||row.version<1)throw Error("INVALID_PAGE_ROW");
  return {membershipEpoch:epoch,version:row.version,rules:parseRules({
    hideOptionalDescription:row.hideOptionalDescription,meetingPlace:row.meetingPlace})};
}
/** Canonical semantic tuple; no client-supplied digest and no dependence on object-key order. */
export function fingerprintInput(c:ReturnType<typeof parseCommand>):string {
  return JSON.stringify([c.membershipEpoch,c.requestId,c.expectedVersion,c.rules.hideOptionalDescription,c.rules.meetingPlace]);
}
// This is an application CAS decision, not a native persistence error. Do not
// broaden it to arbitrary failures by comparing a message or error name.
class PageStaleVersion extends Error {
  constructor(){super("PAGE_STALE_VERSION");}
}
export const isPageStaleVersion=(error:unknown):boolean=>error instanceof PageStaleVersion;
type PageSaveStaleBeforeStage = Readonly<{ membershipEpoch:string; requestId:string; expectedVersion:number }>;
const staleBeforeStage=new WeakMap<PageStaleVersion,PageSaveStaleBeforeStage>();
// Only the Page storage adapter calls this after correlating the transaction
// abort with the exact error thrown by its own pre-stage CAS decision.
export function recordPageSaveStaleBeforeStage(error:unknown, command:PageSaveStaleBeforeStage):void {
  if(error instanceof PageStaleVersion && !staleBeforeStage.has(error)){
    const {membershipEpoch,requestId,expectedVersion}=command;
    staleBeforeStage.set(error,Object.freeze({membershipEpoch,requestId,expectedVersion}));
  }
}
export function readPageSaveStaleBeforeStage(error:unknown):PageSaveStaleBeforeStage|undefined {
  return error instanceof PageStaleVersion ? staleBeforeStage.get(error) : undefined;
}
export function decide(before:Snapshot,c:ReturnType<typeof parseCommand>,scope:Identity,digest:string,prior?:ReceiptRow|null) {
  if(c.membershipEpoch!==before.membershipEpoch)throw Error("PAGE_MEMBERSHIP_CHANGED");
  if(prior){
    if(!sameScope(prior,scope)||prior.membershipEpoch!==c.membershipEpoch||prior.requestId!==c.requestId)
      throw Error("PAGE_SCOPE_MISMATCH");
    if(prior.fingerprint!==digest)throw Error("PAGE_REQUEST_ID_CONFLICT");
    const {membershipEpoch,requestId,version,changed}=prior;
    return {snapshot:before,receipt:{membershipEpoch,requestId,version,changed},replay:true};
  }
  if(before.version!==c.expectedVersion)throw new PageStaleVersion();
  const changed=before.rules.hideOptionalDescription!==c.rules.hideOptionalDescription ||
    before.rules.meetingPlace!==c.rules.meetingPlace;
  if(changed && before.version>=2147483647)throw Error("PAGE_VERSION_EXHAUSTED");
  const version=before.version+Number(changed);
  const receipt={membershipEpoch:c.membershipEpoch,requestId:c.requestId,version,changed};
  return {snapshot:changed?{membershipEpoch:c.membershipEpoch,version,rules:c.rules}:before,receipt,replay:false};
}
