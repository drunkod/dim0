import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {stripeTestConfig} from "./stripe-test-client.ts";

export type BillingPlan="free"|"basic"|"plus";
export type BillingStatus="active"|"trialing"|"past_due"|"canceled"|"incomplete";
type Environment=Record<string,string|undefined>;
type BillingRow={
  accountId:string;plan:BillingPlan;status:BillingStatus;cancelAtPeriodEnd:boolean;
  periodStartMs:number|null;periodEndMs:number|null;boardQuotaVersion:number;
};
const truthy=(value:string|undefined)=>["1","true","yes","on"].includes(value?.trim().toLowerCase()??"");
export const stripeBillingRequired=["STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","STRIPE_PRICE_PLUS_MONTHLY","STRIPE_PRICE_BASIC_MONTHLY","APP_BASE_URL"] as const;

/** Original flag+keys contract; the additional rollout switch is deliberate:
 * never turn on paid gates on an existing deployment before its operator
 * explicitly opts into the read-only Jazz summary/owned-board increment. */
export function jazzBillingEnabled(env:Environment=process.env):boolean{
  return truthy(env.VITE_BILLING_ENABLED)&&truthy(env.PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED)&&
    stripeBillingRequired.every(key=>!!env[key]?.trim());
}
const grantsPaid=(status:BillingStatus)=>status==="active"||status==="trialing"||status==="past_due";
export function effectiveJazzBilling(row:BillingRow|null,enabled:boolean,now=Date.now()){
  if(!enabled)return {plan:"plus" as BillingPlan,status:"active" as BillingStatus,cancel_at_period_end:false,current_period_start:null,current_period_end:null};
  // Keep the original past_due grace. An explicitly scheduled cancellation
  // ends at its recorded period end even if the status event is delayed.
  const expired=!!row?.cancelAtPeriodEnd&&row.periodEndMs!==null&&row.periodEndMs<=now;
  const status=expired?"canceled" as const:row?.status??"active";
  const plan=grantsPaid(status)?row?.plan??"free":"free";
  const iso=(value:number|null|undefined)=>value==null?null:new Date(value).toISOString();
  return {plan,status,cancel_at_period_end:!!row?.cancelAtPeriodEnd,
    current_period_start:iso(row?.periodStartMs),current_period_end:iso(row?.periodEndMs)};
}
export const ownedBoardLimit=(plan:BillingPlan,enabled:boolean):number|null=>enabled&&plan==="free"?5:null;
export async function readBillingRow(db:Pick<Db,"one">,accountId:string){
  const row=await db.one(app.accountBillingStates.where({id:accountId}));
  if(row&&row.accountId!==accountId)throw Error("BILLING_ACCOUNT_MISMATCH");
  return row??null;
}

/** All fields are from the verified account, never the caller's plan/expiry.
 * Payment actions remain explicitly unavailable. No provider request here. */
export async function readJazzBillingSummary(db:Pick<Db,"all"|"one">,accountId:string,env:Environment=process.env,now=Date.now()){
  const enabled=jazzBillingEnabled(env);
  const row=enabled?await readBillingRow(db,accountId):null;
  const state=effectiveJazzBilling(row,enabled,now);
  const test=stripeTestConfig(enabled,env);
  const binding=test?await db.one(app.accountStripeBindings.where({id:accountId})):null;
  if(binding&&binding.accountId!==accountId)throw Error("BILLING_ACCOUNT_MISMATCH");
  const checkoutAvailable=!!test&&!(row&&row.plan!=="free"&&grantsPaid(row.status));
  const owned=(await db.all(app.boards.where({ownerId:accountId}))).length;
  return {account_id:accountId,billing_enabled:enabled,...state,checkout_available:checkoutAvailable,portal_available:!!test&&!!binding?.customerId,
    ...(test?{test_mode:true as const,checkout_request_id:binding?.checkoutRequestId??null,checkout_pending_plan:binding?.checkoutPlan??null}:{}),
    owned_boards:owned,owned_board_limit:ownedBoardLimit(state.plan,enabled)};
}
export async function jazzBillingRequest(request:Request,db:Pick<Db,"all"|"one">,verifiedAccountId:string,env:Environment=process.env,now=Date.now()){
  const headers={"cache-control":"no-store","referrer-policy":"no-referrer"};
  const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
  if(request.method!=="GET")return json({error:"METHOD_NOT_ALLOWED"},405);
  if(new URL(request.url).pathname!=="/patchboard-private/api/billing/summary"||new URL(request.url).search)return json({error:"Not found"},404);
  if(request.headers.get("x-expected-account-id")!==verifiedAccountId)return json({error:"ACCOUNT_CHANGED"},403);
  try{return json(await readJazzBillingSummary(db,verifiedAccountId,env,now))}
  catch{return json({error:"BILLING_SUMMARY_UNAVAILABLE"},503)}
}
