import {z} from "zod";
import {createHash} from "node:crypto";

type Env=Record<string,string|undefined>;
export type PaidPlan="basic"|"plus";
export type StripeTestConfig={secretKey:string;webhookSecret:string;origin:string;prices:Record<PaidPlan,string>};
const id=(prefix:string)=>z.string().regex(new RegExp("^"+prefix+"[A-Za-z0-9_]{1,200}$"));
const customerId=id("cus_"),checkoutId=id("cs_test_"),subscriptionId=id("sub_");
export const stripeTestConfig=(enabled:boolean,env:Env=process.env):StripeTestConfig|null=>{
  if(!enabled||env.PATCHBOARD_JAZZ_STRIPE_TEST_ENABLED!=="1"||!env.STRIPE_SECRET_KEY?.startsWith("sk_test_")||
    !env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_"))return null;
  const basic=env.STRIPE_PRICE_BASIC_MONTHLY,plus=env.STRIPE_PRICE_PLUS_MONTHLY;
  if(!id("price_").safeParse(basic).success||!id("price_").safeParse(plus).success||basic===plus||!basic||!plus)return null;
  try{
    const url=new URL(env.APP_BASE_URL??"");
    if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||
      (env.PATCHBOARD_PRIVATE_ORIGIN!==undefined&&env.PATCHBOARD_PRIVATE_ORIGIN!==url.origin))return null;
    return {secretKey:env.STRIPE_SECRET_KEY,webhookSecret:env.STRIPE_WEBHOOK_SECRET,origin:url.origin,prices:{basic,plus}};
  }catch{return null}
};
export const stripeOperationKey=(kind:string,...identity:string[])=>"sashai-"+createHash("sha256").update(JSON.stringify([kind,...identity])).digest("hex");
export class StripeTestFailure extends Error{
  constructor(readonly code:string,readonly status=502){super(code);this.name="StripeTestFailure"}
}
const hosted=(host:string)=>z.string().url().refine(value=>{
  const u=new URL(value);return u.protocol==="https:"&&u.hostname===host&&!u.port&&!u.username&&!u.password;
});
const checkoutSchema=z.object({id:checkoutId,customer:customerId,livemode:z.literal(false),
  status:z.enum(["open","complete","expired"]),url:hosted("checkout.stripe.com").nullable()});
const period=z.number().int().positive().max(8_640_000_000_000).nullable().optional();
const subscription=z.object({id:subscriptionId,customer:customerId,livemode:z.literal(false),status:z.string(),
  cancel_at_period_end:z.boolean(),cancel_at:period,current_period_start:period,current_period_end:period,
  items:z.object({data:z.array(z.object({price:z.object({id:id("price_")}),current_period_start:period,current_period_end:period}))})});
export type StripeSubscription=z.infer<typeof subscription>;
export type StripeCheckout=z.infer<typeof checkoutSchema>;
export interface StripeTestProvider{
  createCustomer(accountId:string,key:string):Promise<string>;
  createCheckout(input:{customerId:string;accountId:string;plan:PaidPlan;priceId:string;origin:string;key:string}):Promise<StripeCheckout>;
  readCheckout(id:string):Promise<StripeCheckout>;
  createPortal(customerId:string,origin:string,key:string):Promise<string>;
  listSubscriptions(customerId:string):Promise<StripeSubscription[]>;
}
/** Fixed Stripe v1 host, no caller-selected provider or redirect. Injectable
 * fetch exists only for isolated tests; production constructs with default. */
export function stripeTestProvider(config:StripeTestConfig,transport:typeof fetch=fetch):StripeTestProvider{
  if(!config.secretKey.startsWith("sk_test_"))throw new StripeTestFailure("STRIPE_TEST_ONLY",503);
  const call=async(path:string,body?:Record<string,string>,key?:string)=>{
    const headers:Record<string,string>={Authorization:"Bearer "+config.secretKey,"Stripe-Version":"2025-04-30.basil"};
    if(body){headers["Content-Type"]="application/x-www-form-urlencoded";if(!key)throw new StripeTestFailure("MISSING_IDEMPOTENCY");headers["Idempotency-Key"]=key}
    try{
      const response=await transport("https://api.stripe.com/v1"+path,{method:body?"POST":"GET",headers,
        ...(body?{body:new URLSearchParams(body)}:{}),redirect:"error",signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new StripeTestFailure("STRIPE_REQUEST_FAILED",response.status===429?429:502);
      return await response.json() as unknown;
    }catch(error){if(error instanceof StripeTestFailure)throw error;throw new StripeTestFailure("STRIPE_REQUEST_UNCONFIRMED")}
  };
  return {
    async createCustomer(accountId,key){
      const value=z.object({id:customerId,livemode:z.literal(false),metadata:z.object({user_uid:z.literal(accountId)})}).parse(await call("/customers",{"metadata[user_uid]":accountId},key));
      return value.id;
    },
    async createCheckout(input){
      return checkoutSchema.parse(await call("/checkout/sessions",{
        mode:"subscription",customer:input.customerId,"line_items[0][price]":input.priceId,"line_items[0][quantity]":"1",
        success_url:input.origin+"/settings/billing?checkout=success",cancel_url:input.origin+"/settings/billing?checkout=cancel",
        client_reference_id:input.accountId,"metadata[user_uid]":input.accountId,"metadata[plan]":input.plan,
        "subscription_data[metadata][user_uid]":input.accountId,"subscription_data[metadata][plan]":input.plan,allow_promotion_codes:"true"
      },input.key));
    },
    async readCheckout(session){return checkoutSchema.parse(await call("/checkout/sessions/"+checkoutId.parse(session)))},
    async createPortal(customer,origin,key){
      return z.object({url:hosted("billing.stripe.com"),customer:z.literal(customer),livemode:z.literal(false)}).parse(await call("/billing_portal/sessions",{customer,return_url:origin+"/settings/billing"},key)).url;
    },
    async listSubscriptions(customer){
      const result=z.object({data:z.array(subscription),has_more:z.literal(false)}).parse(await call("/subscriptions?"+new URLSearchParams({customer:customerId.parse(customer),status:"all",limit:"100"})));
      if(result.data.some(row=>row.customer!==customer))throw new StripeTestFailure("STRIPE_CUSTOMER_MISMATCH");
      return result.data;
    }
  };
}
