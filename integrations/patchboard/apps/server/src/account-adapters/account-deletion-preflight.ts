import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {readBillingRow} from "../jazz-billing.ts";

type Reader=Pick<Db,"all"|"one">;
export type DeletionBlocker="OWNED_BOARDS_REQUIRE_EXPLICIT_DISPOSITION"|"WORKSPACE_OWNERSHIP_REQUIRES_RESOLUTION"|"BILLING_REQUIRES_RESOLUTION";

/** Exact canonical account inventory. Content/IDs remain server-side.
 * Shared board authorship is historical attribution, not private ownership. */
export async function collectAccountDeletionRows(db:Reader,accountId:string){
  const account={accountId};
  const [boards,boardMembers,baseMembers,workspaceMembers,createdWorkspaces,ownerSets,invites,cursors,
    subscriptions,subscriptionReceipts,issues,issueReceipts,threads,messages,chatReceipts,memory,memoryReceipts,
    preferences,preferenceReceipts,activity,billing]=await Promise.all([
    db.all(app.boards.where({ownerId:accountId})),db.all(app.boardMembers.where({userId:accountId})),
    db.all(app.baseMemberships.where({actorId:accountId})),db.all(app.workspaceMemberships.where({actorId:accountId})),
    db.all(app.workspaces.where({createdBy:accountId})),db.all(app.workspaceOwnerSets.where({})),
    db.all(app.boardInvites.where({})),db.all(app.cursors.where({userId:accountId})),
    db.all(app.topicSubscriptions.where(account)),db.all(app.topicSubscriptionReceipts.where(account)),
    db.all(app.newsletterIssues.where(account)),db.all(app.newsletterIssueReceipts.where(account)),
    db.all(app.assistantChatThreads.where(account)),db.all(app.assistantChatMessages.where(account)),
    db.all(app.assistantChatReceipts.where(account)),db.all(app.assistantMemoryBuckets.where(account)),
    db.all(app.assistantMemoryReceipts.where(account)),db.all(app.accountPreferences.where(account)),
    db.all(app.accountPreferenceReceipts.where(account)),db.all(app.accountPreferenceActivity.where(account)),
    readBillingRow(db,accountId),
  ]);
  const ownedWorkspaces=new Set([
    ...createdWorkspaces.map(row=>row.id),
    ...workspaceMembers.filter(row=>row.role==="owner").map(row=>row.workspaceId),
    ...ownerSets.filter(row=>Array.isArray(row.ownerActorIds)&&row.ownerActorIds.includes(accountId)).map(row=>row.workspaceId),
  ]);
  const blockers:DeletionBlocker[]=[];
  if(boards.length)blockers.push("OWNED_BOARDS_REQUIRE_EXPLICIT_DISPOSITION");
  if(ownedWorkspaces.size)blockers.push("WORKSPACE_OWNERSHIP_REQUIRES_RESOLUTION");
  // Status snapshot is not a Stripe cancellation. Even scheduled expiry
  // is not proof that provider-side obligations have ended.
  const stripeBinding=await db.one(app.accountStripeBindings.where({id:accountId}));
  const stripeEvents=await db.all(app.accountStripeEvents.where({accountId}));
  // A checkout retirement still links a customer and session even if its binding is missing.
  const retirements=stripeBinding||stripeEvents.length?[]:await db.all(app.accountStripeCheckoutRetirements.where(account));
  if(stripeBinding||stripeEvents.length||retirements.length||billing&&billing.plan!=="free"&&["active","trialing","past_due"].includes(billing.status))blockers.push("BILLING_REQUIRES_RESOLUTION");
  return {blockers,ownedBoards:boards.length,ownedWorkspaces:ownedWorkspaces.size,
    privateRows:{subscriptions,subscriptionReceipts,issues,issueReceipts,threads,messages,chatReceipts,memory,memoryReceipts,preferences,preferenceReceipts,activity},
    billing,relationships:{boardMembers,baseMembers,workspaceMembers,targetedInvites:invites.filter(row=>row.intendedUserId===accountId),cursors}};
}
export async function readAccountDeletionPreflight(db:Reader,accountId:string){
  const rows=await collectAccountDeletionRows(db,accountId);
  return {account_id:accountId,mutation_available:false as const,identity_finalization_pending:true as const,
    blockers:rows.blockers,owned_boards:rows.ownedBoards,owned_workspaces:rows.ownedWorkspaces,
    private_rows:Object.values(rows.privateRows).reduce((sum,list)=>sum+list.length,0)+(rows.billing?1:0),
    relationships:Object.values(rows.relationships).reduce((sum,list)=>sum+list.length,0)};
}
/** Read-only authenticated preview; intentionally no destructive HTTP method. */
export async function accountDeletionPreflightRequest(request:Request,db:Reader,accountId:string){
  const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
  if(request.method!=="GET")return json({error:"METHOD_NOT_ALLOWED"},405);
  if(new URL(request.url).pathname!=="/patchboard-private/api/account/deletion/preflight"||new URL(request.url).search)return json({error:"Not found"},404);
  if(request.headers.get("x-expected-account-id")!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
  try{return json(await readAccountDeletionPreflight(db,accountId))}
  catch{return json({error:"ACCOUNT_DELETION_PREFLIGHT_UNAVAILABLE"},503)}
}
