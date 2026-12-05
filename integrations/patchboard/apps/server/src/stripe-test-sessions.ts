import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {readBillingRow,jazzBillingEnabled} from "./jazz-billing.ts";
import {stripeTestConfig,stripeTestProvider,stripeOperationKey,StripeTestFailure,type StripeTestProvider,type StripeTestConfig,type PaidPlan} from "./stripe-test-client.ts";
import {z} from "zod";
import {uuidFromHash} from "./canvas-commit-identity.ts";
const retirementId=(accountId:string,requestId:string)=>uuidFromHash("sashai:stripe-expired-checkout:v1",accountId,requestId);
import {boundedStripeBody} from "./stripe-test-webhook.ts";
type Tx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
export const readStripeBinding=async(db:Pick<Db,"one">,accountId:string)=>{
  const row=await db.one(app.accountStripeBindings.where({id:accountId}));
  if(row&&row.accountId!==accountId)throw new StripeTestFailure("BILLING_ACCOUNT_MISMATCH",409);
  return row??null;
};
const exact=(row:Awaited<ReturnType<typeof readStripeBinding>>,requestId:string,plan:PaidPlan,config:StripeTestConfig)=>{
  if(!row||row.checkoutRequestId!==requestId||row.checkoutPlan!==plan||row.checkoutPriceId!==config.prices[plan]||row.checkoutOrigin!==config.origin)
    throw new StripeTestFailure("CHECKOUT_INTENT_CONFLICT",409);
  return row;
};
const change=async(db:Db,accountId:string,action:(tx:Tx)=>Promise<void>)=>{
  const result=await db.serializableTransaction(action);await result.wait({timeoutMs:10000});
  const row=await readStripeBinding(db,accountId);if(!row)throw new StripeTestFailure("CHECKOUT_INTENT_UNCONFIRMED");return row;
};
/** One durable checkout reservation per account in this test-mode increment.
 * An unknown or expired prior checkout is never replaced automatically. */
export async function beginStripeTestCheckout(db:Db,accountId:string,plan:PaidPlan,requestId:string,config:StripeTestConfig,provider:StripeTestProvider,now=Date.now()){
  if(!config.secretKey.startsWith("sk_test_"))throw new StripeTestFailure("STRIPE_TEST_ONLY",503);
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(requestId))throw new StripeTestFailure("INVALID_REQUEST_ID",400);
  const row=await change(db,accountId,async tx=>{
    if(await tx.one(app.accountPrivateCleanupReceipts.where({id:accountId})))throw new StripeTestFailure("ACCOUNT_UNAVAILABLE",409);
    const billing=await readBillingRow(tx,accountId);
    if(billing&&billing.plan!=="free"&&["active","trialing","past_due"].includes(billing.status))throw new StripeTestFailure("USE_BILLING_PORTAL",409);
    if(await tx.one(app.accountStripeCheckoutRetirements.where({id:retirementId(accountId,requestId)})))throw new StripeTestFailure("CHECKOUT_REQUEST_RETIRED",409);
    const prior=await readStripeBinding(tx,accountId);
    if(prior){exact(prior,requestId,plan,config);return}
    tx.insert(app.accountStripeBindings,{accountId,customerId:"",checkoutRequestId:requestId,checkoutPlan:plan,
      checkoutPriceId:config.prices[plan],checkoutOrigin:config.origin,startedAtMs:now,checkoutSessionId:"",version:1},{id:accountId});
  });
  const bound=exact(row,requestId,plan,config);
  // Stripe may prune API-v1 idempotency keys at 24h. Never recreate an
  // unconfirmed customer/session after the conservative retry window.
  if(!bound.checkoutSessionId&&(now<bound.startedAtMs||now-bound.startedAtMs>=20*3600000))throw new StripeTestFailure("CHECKOUT_RECONCILIATION_REQUIRED",409);
  let customer=bound.customerId;
  if(!customer){
    customer=await provider.createCustomer(accountId,stripeOperationKey("customer",accountId,requestId));
    await change(db,accountId,async tx=>{
      const current=exact(await readStripeBinding(tx,accountId),requestId,plan,config);
      if(current.customerId&&current.customerId!==customer)throw new StripeTestFailure("STRIPE_CUSTOMER_MISMATCH",409);
      const others=await tx.all(app.accountStripeBindings.where({customerId:customer}));
      if(others.some(other=>other.accountId!==accountId))throw new StripeTestFailure("STRIPE_CUSTOMER_MISMATCH",409);
      if(!current.customerId)tx.update(app.accountStripeBindings,accountId,{customerId:customer,version:current.version+1});
    });
  }
  const current=exact(await readStripeBinding(db,accountId),requestId,plan,config);
  if(current.customerId!==customer)throw new StripeTestFailure("STRIPE_CUSTOMER_MISMATCH",409);
  if(!current.checkoutSessionId&&(await provider.listSubscriptions(customer)).some(s=>!["canceled","incomplete_expired"].includes(s.status)))
    throw new StripeTestFailure("USE_BILLING_PORTAL",409);
  const dispatch=exact(await readStripeBinding(db,accountId),requestId,plan,config);
  if(dispatch.customerId!==customer||dispatch.version!==current.version)throw new StripeTestFailure("CHECKOUT_INTENT_CONFLICT",409);
  if(!current.checkoutSessionId&&(Date.now()<current.startedAtMs||Date.now()-current.startedAtMs>=20*3600000))throw new StripeTestFailure("CHECKOUT_RECONCILIATION_REQUIRED",409);
  const session=current.checkoutSessionId?await provider.readCheckout(current.checkoutSessionId):await provider.createCheckout({
    customerId:customer,accountId,plan,priceId:current.checkoutPriceId,origin:current.checkoutOrigin,key:stripeOperationKey("checkout",accountId,requestId)
  });
  if(session.customer!==customer||!session.id.startsWith("cs_test_")||session.livemode!==false)throw new StripeTestFailure("STRIPE_CUSTOMER_MISMATCH");
  if(current.checkoutSessionId&&current.checkoutSessionId!==session.id)throw new StripeTestFailure("CHECKOUT_INTENT_CONFLICT",409);
  await change(db,accountId,async tx=>{
    const live=exact(await readStripeBinding(tx,accountId),requestId,plan,config);
    if(live.customerId!==customer||live.checkoutSessionId&&live.checkoutSessionId!==session.id)throw new StripeTestFailure("CHECKOUT_INTENT_CONFLICT",409);
    if(!live.checkoutSessionId)tx.update(app.accountStripeBindings,accountId,{checkoutSessionId:session.id,version:live.version+1});
  });
  if(session.status==="expired")throw new StripeTestFailure("CHECKOUT_EXPIRED",409);
  if(session.status!=="open"||!session.url)throw new StripeTestFailure("CHECKOUT_RECONCILIATION_REQUIRED",409);
  return {checkout_url:session.url,session_id:session.id};
}
/** Explicitly replace only a provider-confirmed expired checkout. Preserve the
 * customer and entitlement, and retire the old key permanently in the same
 * transaction as the new reservation. Never release an unknown session. */
export async function replaceExpiredStripeCheckout(db:Db,accountId:string,plan:PaidPlan,requestId:string,expiredRequestId:string,config:StripeTestConfig,provider:StripeTestProvider,now=Date.now()){
  if(!config.secretKey.startsWith("sk_test_"))throw new StripeTestFailure("STRIPE_TEST_ONLY",503);
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(requestId)||!/^[A-Za-z0-9_-]{1,100}$/.test(expiredRequestId)||requestId===expiredRequestId)throw new StripeTestFailure("INVALID_REQUEST_ID",400);
  const old=await readStripeBinding(db,accountId);
  const receipt=await db.one(app.accountStripeCheckoutRetirements.where({id:retirementId(accountId,expiredRequestId)}));
  const assertReceipt=(r:NonNullable<typeof receipt>)=>{
    if(r.accountId!==accountId||r.requestId!==expiredRequestId||r.replacementRequestId!==requestId||r.replacementPlan!==plan||r.replacementPriceId!==config.prices[plan]||r.replacementOrigin!==config.origin)throw new StripeTestFailure("CHECKOUT_INTENT_CONFLICT",409);
  };
  if(receipt){assertReceipt(receipt);exact(old,requestId,plan,config);return beginStripeTestCheckout(db,accountId,plan,requestId,config,provider,now)}
  if(!old||old.checkoutRequestId!==expiredRequestId||!old.customerId||!old.checkoutSessionId)throw new StripeTestFailure("CHECKOUT_RECONCILIATION_REQUIRED",409);
  const priorBilling=await readBillingRow(db,accountId);
  const session=await provider.readCheckout(old.checkoutSessionId);
  if(session.id!==old.checkoutSessionId||session.customer!==old.customerId||session.livemode!==false)throw new StripeTestFailure("STRIPE_CUSTOMER_MISMATCH");
  if(session.status!=="expired")throw new StripeTestFailure("CHECKOUT_RECONCILIATION_REQUIRED",409);
  if((await provider.listSubscriptions(old.customerId)).some(s=>s.customer!==old.customerId||s.livemode!==false||!["canceled","incomplete_expired"].includes(s.status)))throw new StripeTestFailure("USE_BILLING_PORTAL",409);
  await change(db,accountId,async tx=>{
    if(await tx.one(app.accountPrivateCleanupReceipts.where({id:accountId})))throw new StripeTestFailure("ACCOUNT_UNAVAILABLE",409);
    const previous=await tx.one(app.accountStripeCheckoutRetirements.where({id:retirementId(accountId,expiredRequestId)}));
    const live=await readStripeBinding(tx,accountId);
    if(previous){assertReceipt(previous);exact(live,requestId,plan,config);return}
    if(!live||live.version!==old.version||live.checkoutRequestId!==expiredRequestId||live.checkoutSessionId!==old.checkoutSessionId||live.customerId!==old.customerId)throw new StripeTestFailure("CHECKOUT_INTENT_CONFLICT",409);
    if(await tx.one(app.accountStripeCheckoutRetirements.where({id:retirementId(accountId,requestId)})))throw new StripeTestFailure("CHECKOUT_REQUEST_RETIRED",409);
    const billing=await readBillingRow(tx,accountId);
    if((billing?.stripeRevision??0)!==(priorBilling?.stripeRevision??0))throw new StripeTestFailure("CHECKOUT_RECONCILIATION_REQUIRED",409);
    if(billing&&billing.plan!=="free"&&["active","trialing","past_due"].includes(billing.status))throw new StripeTestFailure("USE_BILLING_PORTAL",409);
    tx.insert(app.accountStripeCheckoutRetirements,{accountId,requestId:expiredRequestId,customerId:old.customerId,sessionId:old.checkoutSessionId,replacementRequestId:requestId,replacementPlan:plan,replacementPriceId:config.prices[plan],replacementOrigin:config.origin},{id:retirementId(accountId,expiredRequestId)});
    tx.update(app.accountStripeBindings,accountId,{checkoutRequestId:requestId,checkoutPlan:plan,checkoutPriceId:config.prices[plan],checkoutOrigin:config.origin,startedAtMs:now,checkoutSessionId:"",version:live.version+1});
  });
  return beginStripeTestCheckout(db,accountId,plan,requestId,config,provider,now);
}
export async function openStripeTestPortal(db:Db,accountId:string,requestId:string,config:StripeTestConfig,provider:StripeTestProvider){
  if(!config.secretKey.startsWith("sk_test_"))throw new StripeTestFailure("STRIPE_TEST_ONLY",503);
  const binding=await readStripeBinding(db,accountId);
  if(!binding?.customerId)throw new StripeTestFailure("STRIPE_CUSTOMER_REQUIRED",409);
  return {portal_url:await provider.createPortal(binding.customerId,config.origin,stripeOperationKey("portal",accountId,requestId))};
}
const command=z.object({request_id:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),plan:z.enum(["basic","plus"]).optional(),replace_expired_request_id:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).optional()}).strict();
export async function stripeTestSessionRequest(request:Request,db:Db,accountId:string,env:Record<string,string|undefined>=process.env,transport:typeof fetch=fetch){
  const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
  const config=stripeTestConfig(jazzBillingEnabled(env),env),url=new URL(request.url);
  if(!config)return json({error:"STRIPE_TEST_UNAVAILABLE"},503);
  if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
  if(url.origin!==config.origin||request.headers.get("origin")!==config.origin||request.headers.get("x-expected-account-id")!==accountId||url.search)return json({error:"ACCOUNT_OR_ORIGIN_CHANGED"},403);
  const checkout=url.pathname==="/patchboard-private/api/billing/checkout-session";
  if(!checkout&&url.pathname!=="/patchboard-private/api/billing/portal-session")return json({error:"Not found"},404);
  try{
    const parsed=command.safeParse(JSON.parse((await boundedStripeBody(request,2048)).toString("utf8")));
    if(!parsed.success)return json({error:"INVALID_INPUT"},400);
    const input=parsed.data;
    if(checkout!==Boolean(input.plan)||!checkout&&input.replace_expired_request_id)return json({error:"INVALID_INPUT"},400);
    const provider=stripeTestProvider(config,transport);
    return json(checkout?(input.replace_expired_request_id?await replaceExpiredStripeCheckout(db,accountId,input.plan!,input.request_id,input.replace_expired_request_id,config,provider):await beginStripeTestCheckout(db,accountId,input.plan!,input.request_id,config,provider)):await openStripeTestPortal(db,accountId,input.request_id,config,provider));
  }catch(error){
    if(error instanceof StripeTestFailure)return json({error:error.code},error.status);
    if(error instanceof SyntaxError)return json({error:"INVALID_INPUT"},400);
    return json({error:"STRIPE_TEST_REQUEST_UNCONFIRMED"},503);
  }
}
