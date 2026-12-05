import {PersistedWriteRejectedError,type Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {uuidFromHash} from "./canvas-commit-identity.ts";
import {readBillingRow,type BillingPlan,type BillingStatus} from "./jazz-billing.ts";
import {StripeTestFailure,type StripeTestConfig,type StripeTestProvider,type StripeSubscription} from "./stripe-test-client.ts";

export type VerifiedStripeTestEvent=Readonly<{eventId:string;fingerprint:string;customerId:string}>;
const stable=(row:StripeSubscription)=>!["canceled","incomplete_expired"].includes(row.status);
const paid=(status:string)=>["active","trialing","past_due"].includes(status);
function stateFromSubscriptions(subs:StripeSubscription[],config:StripeTestConfig){
  const relevant=subs.filter(stable);
  if(relevant.length>1)throw new StripeTestFailure("MULTIPLE_STRIPE_SUBSCRIPTIONS",409);
  const sub=relevant[0];
  const status:BillingStatus=sub?(paid(sub.status)?sub.status as BillingStatus:"incomplete"):(subs.length?"canceled":"active");
  const item=sub?.items.data;
  if(sub&&paid(status)&&item?.length!==1)throw new StripeTestFailure("STRIPE_PRICE_RECONCILIATION_REQUIRED",409);
  const price=item?.[0]?.price.id;
  const plan:BillingPlan=paid(status)&&price===config.prices.basic?"basic":paid(status)&&price===config.prices.plus?"plus":"free";
  const start=sub?.current_period_start??item?.[0]?.current_period_start??null;
  const end=sub?.current_period_end??item?.[0]?.current_period_end??null;
  const cancel=sub?.cancel_at??null;
  return {plan,status,cancelAtPeriodEnd:!!sub&&(sub.cancel_at_period_end||cancel!==null),
    periodStartMs:start===null?null:start*1000,
    periodEndMs:cancel===null?(end===null?null:end*1000):Math.min(cancel,end??cancel)*1000};
}
class StripeStateChanged extends Error{}
const receiptId=(id:string)=>uuidFromHash("sashai:stripe-test-event:v1",id);
/** Event content is a notification, NOT entitlement data. Stripe says
 * timestamps cannot order events. Fetch the canonical customer's present
 * subscription list, then compare the revision captured BEFORE the fetch in
 * the same transaction that writes the plan and immutable event receipt. */
export async function reconcileStripeTestEvent(db:Db,event:VerifiedStripeTestEvent,config:StripeTestConfig,provider:StripeTestProvider){
  if(!config.secretKey.startsWith("sk_test_"))throw new StripeTestFailure("STRIPE_TEST_ONLY",503);
  const id=receiptId(event.eventId);
  const replay=(prior:{eventId:string;fingerprint:string;stripeRevision:number})=>{
    if(prior.eventId!==event.eventId||prior.fingerprint!==event.fingerprint)throw new StripeTestFailure("STRIPE_EVENT_ID_CONFLICT",409);
    return {processed:true,replayed:true,revision:prior.stripeRevision};
  };
  for(let attempt=0;attempt<3;attempt++){
    const prior=await db.one(app.accountStripeEvents.where({id}));
    if(prior)return replay(prior);
    const bindings=await db.all(app.accountStripeBindings.where({customerId:event.customerId}));
    if(!bindings.length)return {processed:false,replayed:false,reason:"UNKNOWN_CUSTOMER"};
    if(bindings.length!==1)throw new StripeTestFailure("STRIPE_CUSTOMER_MISMATCH",409);
    const binding=bindings[0]!,accountId=binding.accountId;
    if(binding.id!==accountId||await db.one(app.accountPrivateCleanupReceipts.where({id:accountId})))throw new StripeTestFailure("ACCOUNT_UNAVAILABLE",409);
    const base=await readBillingRow(db,accountId);
    const revision=base?.stripeRevision??0;
    const subs=await provider.listSubscriptions(event.customerId);
    if(subs.some(sub=>sub.customer!==event.customerId||sub.livemode!==false))throw new StripeTestFailure("STRIPE_CUSTOMER_MISMATCH",409);
    const state=stateFromSubscriptions(subs,config);
    try{
      const result=await db.serializableTransaction(async tx=>{
        const receipt=await tx.one(app.accountStripeEvents.where({id}));if(receipt)return replay(receipt);
        const liveBinding=await tx.one(app.accountStripeBindings.where({id:accountId}));
        if(!liveBinding||liveBinding.accountId!==accountId||liveBinding.customerId!==event.customerId||
          liveBinding.version!==binding.version||await tx.one(app.accountPrivateCleanupReceipts.where({id:accountId})))throw new StripeStateChanged();
        const current=await readBillingRow(tx,accountId);
        if((current?.stripeRevision??0)!==revision)throw new StripeStateChanged();
        if(revision>=2147483647)throw new StripeTestFailure("STRIPE_REVISION_EXHAUSTED",409);
        const stripeRevision=revision+1;
        if(current)tx.update(app.accountBillingStates,accountId,{...state,stripeRevision});
        else tx.insert(app.accountBillingStates,{accountId,...state,stripeRevision},{id:accountId});
        tx.insert(app.accountStripeEvents,{accountId,eventId:event.eventId,fingerprint:event.fingerprint,stripeRevision,plan:state.plan,status:state.status},{id});
        return {processed:true,replayed:false,revision:stripeRevision};
      });
      await result.wait({timeoutMs:10000});return result.value;
    }catch(error){
      if(error instanceof StripeStateChanged||(error instanceof PersistedWriteRejectedError&&["serialization_conflict","transaction_conflict"].includes(error.code)))continue;
      throw error;
    }
  }
  throw new StripeTestFailure("STRIPE_RECONCILIATION_RETRY",503);
}
