/**
 * Bounded, unmounted account-private cleanup transaction. The caller must
 * have blocked all new admissions and drained existing work. The SQL port
 * checks its exact durable intent, session rows and MCP leases/grants again.
 * A receipt proves this Jazz cleanup only, never identity finalization.
 */
import type {Db} from "jazz-tools";
import type {DatabaseSync} from "node:sqlite";
import {app} from "@patchboard/jazz-schema";
import {collectAccountDeletionRows,readAccountDeletionPreflight,type DeletionBlocker} from "./account-deletion-preflight.ts";
import {assertAccountDeletionQuiesced,type DeletionIdentity} from "./account-deletion-identity.ts";

export class AccountDeletionBlocked extends Error{
  constructor(readonly blockers:readonly DeletionBlocker[]){super("ACCOUNT_DELETION_BLOCKED");this.name="AccountDeletionBlocked"}
}
/** Replay an exact cleanup receipt only while its account inventory remains empty. */
export async function cleanupQuiescedAccount(db:Db,sql:DatabaseSync,identity:DeletionIdentity,now=Date.now()){
  assertAccountDeletionQuiesced(sql,identity);
  const result=await db.serializableTransaction(async tx=>{
    assertAccountDeletionQuiesced(sql,identity);
    const previous=await tx.one(app.accountPrivateCleanupReceipts.where({id:identity.accountId}));
    if(previous){
      if(previous.accountId!==identity.accountId||previous.requestId!==identity.requestId)throw Error("DELETION_INTENT_MISMATCH");
      const current=await readAccountDeletionPreflight(tx,identity.accountId);
      if(current.blockers.length)throw new AccountDeletionBlocked(current.blockers);
      if(current.private_rows||current.relationships)throw Error("PRIVATE_CLEANUP_UNCONFIRMED");
      assertAccountDeletionQuiesced(sql,identity);
      return {accountId:previous.accountId,requestId:previous.requestId,completedAtEpochMs:previous.completedAtEpochMs,
        privateRowsRemoved:previous.privateRowsRemoved,relationshipsRemoved:previous.relationshipsRemoved,
        replayed:true,privateCleanupComplete:true as const,identityFinalized:false as const};
    }
    const rows=await collectAccountDeletionRows(tx,identity.accountId);
    if(rows.blockers.length)throw new AccountDeletionBlocked(rows.blockers);
    assertAccountDeletionQuiesced(sql,identity);
    const p=rows.privateRows,r=rows.relationships;
    for(const row of p.issues)tx.delete(app.newsletterIssues,row.id);
    for(const row of p.issueReceipts)tx.delete(app.newsletterIssueReceipts,row.id);
    for(const row of p.subscriptions)tx.delete(app.topicSubscriptions,row.id);
    for(const row of p.subscriptionReceipts)tx.delete(app.topicSubscriptionReceipts,row.id);
    for(const row of p.messages)tx.delete(app.assistantChatMessages,row.id);
    for(const row of p.chatReceipts)tx.delete(app.assistantChatReceipts,row.id);
    for(const row of p.threads)tx.delete(app.assistantChatThreads,row.id);
    for(const row of p.memory)tx.delete(app.assistantMemoryBuckets,row.id);
    for(const row of p.memoryReceipts)tx.delete(app.assistantMemoryReceipts,row.id);
    for(const row of p.preferences)tx.delete(app.accountPreferences,row.id);
    for(const row of p.preferenceReceipts)tx.delete(app.accountPreferenceReceipts,row.id);
    for(const row of p.activity)tx.delete(app.accountPreferenceActivity,row.id);
    if(rows.billing)tx.delete(app.accountBillingStates,identity.accountId);
    for(const row of r.boardMembers)tx.delete(app.boardMembers,row.id);
    for(const row of r.baseMembers)tx.delete(app.baseMemberships,row.id);
    for(const row of r.workspaceMembers)tx.delete(app.workspaceMemberships,row.id);
    for(const row of r.targetedInvites)tx.delete(app.boardInvites,row.id);
    for(const row of r.cursors)tx.delete(app.cursors,row.id);
    const receipt={accountId:identity.accountId,requestId:identity.requestId,completedAtEpochMs:now,
      privateRowsRemoved:Object.values(p).reduce((sum,list)=>sum+list.length,0)+(rows.billing?1:0),
      relationshipsRemoved:Object.values(r).reduce((sum,list)=>sum+list.length,0)};
    tx.insert(app.accountPrivateCleanupReceipts,receipt,{id:identity.accountId});
    return {...receipt,replayed:false,privateCleanupComplete:true as const,identityFinalized:false as const};
  });
  await result.wait({timeoutMs:10000});
  return result.value;
}
