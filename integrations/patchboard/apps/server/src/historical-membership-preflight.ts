import {createHash} from "node:crypto";
import {z} from "zod";
import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {uuidFromHash} from "./canvas-commit-identity.ts";

// build/schema.sql: source identities are SERIAL with INT references. Larger
// JS-safe keys cannot identify rows from this PostgreSQL projection.
const positiveId=z.number().int().min(1).max(2_147_483_647);
const sourceUid=z.string().min(1).max(128);
const targetId=z.string().uuid().transform(value=>value.toLowerCase());
const graphUid=z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i);
const inputSchema=z.object({
  graph:z.object({id:positiveId,uid:graphUid,visibility:z.literal("private"),readonly:z.literal(false),deleted_at:z.null()}).strict(),
  users:z.array(z.object({id:positiveId,uid:sourceUid}).strict()).min(1).max(500),
  graph_user:z.array(z.object({id:positiveId,graph_id:positiveId,user_id:positiveId,
    role:z.enum(["owner","member","viewer"]),created_at:z.string().min(1).max(64)}).strict()).min(1).max(500),
  // A reviewed external identity mapping, not derived from email, name, or
  // legacy IDs alone. The caller must attest it from an authorized export.
  mapping:z.array(z.object({sourceUserId:positiveId,sourceUserUid:sourceUid,targetAccountId:targetId}).strict()).min(1).max(500),
}).strict();

type PreflightCode="INVALID_REVIEW"|"EXPORT_DIGEST_MISMATCH"|"PLAN_CHANGED"|"TARGET_MEMBERSHIP_INCOMPLETE"|"INVALID_SOURCE"|"SOURCE_SCOPE_MISMATCH"|"AMBIGUOUS_SOURCE"|"OWNER_NOT_UNIQUE"|
  "UNTRUSTED_OR_AMBIGUOUS_MAPPING"|"TARGET_DELETED"|"TARGET_OWNER_OR_VISIBILITY_CONFLICT"|
  "TARGET_MEMBERSHIP_CONFLICT"|"TARGET_MEMBERSHIP_ID_COLLISION";
export class HistoricalMembershipPreflightError extends Error {
  constructor(readonly code:PreflightCode){super(code);this.name="HistoricalMembershipPreflightError";}
}
const fail=(code:PreflightCode):never=>{throw new HistoricalMembershipPreflightError(code);};
const canonicalBoardId=(uid:string)=>{
  const raw=uid.replaceAll("-","").toLowerCase();
  return [raw.slice(0,8),raw.slice(8,12),raw.slice(12,16),raw.slice(16,20),raw.slice(20)].join("-");
};

/** Decode only unambiguous JSON. Never expose source text or parser diagnostics. */
export function decodeHistoricalMembershipJson(bytes:Uint8Array,code:"INVALID_SOURCE"|"INVALID_REVIEW"):unknown{
  try{
    // Preserve a leading BOM for JSON.parse to reject, rather than silently stripping it.
    const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
    const value:unknown=JSON.parse(text);
    // JSON.parse validates the grammar but drops earlier keys before a reviver runs.
    // Scan the original, consuming whole strings so punctuation in values is inert.
    // Only keys have a following colon; compare their decoded names per object.
    const objects:Set<string>[]=[];
    for(const [token,quoted,colon] of text.matchAll(/[{}]|("(?:[^"\\]|\\.)*")(\s*:)?/g)){
      if(token==="{")objects.push(new Set());
      else if(token==="}")objects.pop();
      else if(colon){
        const names=objects.at(-1)!;
        const key:string=JSON.parse(quoted!);
        if(names.has(key))return fail(code);
        names.add(key);
      }
    }
    return value;
  }catch{return fail(code);}
}

/** Offline, read-only planning for ONE active private legacy board. No route,
 * apply method, account linking, invitation, or production export reader.
 * A caller must supply a frozen reviewed source snapshot and trusted mapping,
 * and use a consistent target read snapshot. Never infer historical identity.
 */
export async function planHistoricalBoardMemberships(reader:Pick<Db,"one"|"all">,raw:unknown){
  const parsed=inputSchema.safeParse(raw);
  if(!parsed.success)return fail("INVALID_SOURCE");
  const {graph,users,graph_user,mapping}=parsed.data;
  const boardId=canonicalBoardId(graph.uid);
  if(graph_user.some(row=>row.graph_id!==graph.id))return fail("SOURCE_SCOPE_MISMATCH");
  if(new Set(graph_user.map(row=>row.id)).size!==graph_user.length||
    new Set(graph_user.map(row=>row.user_id)).size!==graph_user.length||
    new Set(users.map(row=>row.id)).size!==users.length||
    new Set(users.map(row=>row.uid)).size!==users.length)return fail("AMBIGUOUS_SOURCE");
  const owners=graph_user.filter(row=>row.role==="owner");
  if(owners.length!==1)return fail("OWNER_NOT_UNIQUE");
  const sourceUsers=new Map(users.map(row=>[row.id,row.uid]));
  const userIds=new Set(graph_user.map(row=>row.user_id));
  if(sourceUsers.size!==userIds.size||[...userIds].some(id=>!sourceUsers.has(id)))return fail("SOURCE_SCOPE_MISMATCH");
  const bySource=new Map(mapping.map(row=>[row.sourceUserId,row]));
  if(mapping.length!==userIds.size||bySource.size!==mapping.length||
    new Set(mapping.map(row=>row.targetAccountId)).size!==mapping.length||
    mapping.some(row=>sourceUsers.get(row.sourceUserId)!==row.sourceUserUid)||
    [...userIds].some(id=>!bySource.has(id)))return fail("UNTRUSTED_OR_AMBIGUOUS_MAPPING");
  const ownerId=bySource.get(owners[0]!.user_id)!.targetAccountId;
  if(await reader.one(app.boardDeletionReceipts.where({id:boardId})))return fail("TARGET_DELETED");
  const board=await reader.one(app.boards.where({id:boardId}));
  if(board&&(board.ownerId!==ownerId||board.visibility!=="private"))return fail("TARGET_OWNER_OR_VISIBILITY_CONFLICT");
  const existing=await reader.all(app.boardMembers.where({boardId}));
  if(!board&&existing.length)return fail("TARGET_MEMBERSHIP_CONFLICT");
  const existingByAccount=new Map(existing.map(row=>[row.userId,row]));
  const expectedAccounts=new Set(graph_user.filter(row=>row.role!=="owner").map(row=>bySource.get(row.user_id)!.targetAccountId));
  if(existingByAccount.size!==existing.length||existing.some(row=>!expectedAccounts.has(row.userId)))return fail("TARGET_MEMBERSHIP_CONFLICT");
  const members=[];
  for(const row of [...graph_user].sort((a,b)=>a.id-b.id)){
    const account=bySource.get(row.user_id)!;
    const targetRole=row.role==="owner"?"owner":row.role==="member"?"editor":"viewer";
    const source={sourceMembershipId:row.id,sourceUserId:row.user_id,sourceUserUid:account.sourceUserUid,
      sourceRole:row.role,sourceCreatedAt:row.created_at,targetAccountId:account.targetAccountId,targetRole};
    if(targetRole==="owner"){
      members.push({...source,targetMembershipId:null,targetRoleVersion:null,status:board?"matched":"missing"});
      continue;
    }
    const match=existingByAccount.get(account.targetAccountId);
    if(match){
      if(match.role!==targetRole||!Number.isSafeInteger(match.roleVersion)||match.roleVersion<1)return fail("TARGET_MEMBERSHIP_CONFLICT");
      members.push({...source,targetMembershipId:match.id,targetRoleVersion:match.roleVersion,status:"matched"});
      continue;
    }
    const id=uuidFromHash("dim0:historical-membership:v1",boardId,account.targetAccountId);
    if(await reader.one(app.boardMembers.where({id})))return fail("TARGET_MEMBERSHIP_ID_COLLISION");
    members.push({...source,targetMembershipId:id,targetRoleVersion:1,status:"missing"});
  }
  const plan={version:1,sourceGraphId:graph.id,sourceGraphUid:graph.uid,boardId,ownerId,
    visibility:"private" as const,boardStatus:board?"matched":"missing",members};
  return {...plan,planHash:createHash("sha256").update(JSON.stringify(plan)).digest("hex")};
}

const sha256=z.string().regex(/^[0-9a-f]{64}$/);
const reviewSchema=z.object({
  boardId:targetId,exportDigest:sha256,reviewedPlanHash:sha256,version:z.literal(1),
}).strict();

/** Read-only verification of the exact reviewed JSON slice. The review must
 * come from a trusted source separate from the export. Supply the transaction
 * reader used for the target check. This does not admit a write or replay.
 * An existing board with a missing member could reflect a later revocation. */
export async function verifyHistoricalMembershipReview(
  reader:Pick<Db,"one"|"all">,bytes:Uint8Array,review:unknown,
){
  const approval=reviewSchema.safeParse(review);
  if(!approval.success)return fail("INVALID_REVIEW");
  const frozen=Buffer.from(bytes);
  const exportDigest=createHash("sha256").update(frozen).digest("hex");
  if(exportDigest!==approval.data.exportDigest)return fail("EXPORT_DIGEST_MISMATCH");
  const source=decodeHistoricalMembershipJson(frozen,"INVALID_SOURCE");
  const parsed=inputSchema.safeParse(source);
  if(!parsed.success)return fail("INVALID_SOURCE");
  if(canonicalBoardId(parsed.data.graph.uid)!==approval.data.boardId)return fail("SOURCE_SCOPE_MISMATCH");
  const plan=await planHistoricalBoardMemberships(reader,parsed.data);
  if(plan.version!==approval.data.version||plan.planHash!==approval.data.reviewedPlanHash)return fail("PLAN_CHANGED");
  if(plan.boardStatus==="matched"&&plan.members.some(member=>member.status==="missing"))
    return fail("TARGET_MEMBERSHIP_INCOMPLETE");
  return {exportDigest,plan};
}
