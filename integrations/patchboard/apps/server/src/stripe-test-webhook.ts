import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import type {Db} from "jazz-tools";
import {z} from "zod";
import {jazzBillingEnabled} from "./jazz-billing.ts";
import {stripeTestConfig,stripeTestProvider,StripeTestFailure} from "./stripe-test-client.ts";
import {reconcileStripeTestEvent} from "./stripe-test-events.ts";
const maxBytes=256*1024;
export async function boundedStripeBody(request:Request,limit=maxBytes){
  const reader=request.body?.getReader();
  if(!reader)throw new StripeTestFailure("INVALID_BODY",400);
  const chunks:Uint8Array[]=[];let total=0;
  try{
    while(true){
      const item=await reader.read();if(item.done)break;
      total+=item.value.byteLength;if(total>limit){await reader.cancel();throw new StripeTestFailure("BODY_TOO_LARGE",413)}
      chunks.push(item.value);
    }
    return Buffer.concat(chunks,total);
  }finally{reader.releaseLock()}
}
/** Verify the raw signed bytes before JSON decoding. Accept rotated v1
 * signatures, exactly one timestamp, five-minute skew, no live/connect events. */
export function verifyStripeTestSignature(raw:Buffer,header:string|null,secret:string,now=Date.now()){
  if(!header||header.length>4096)throw new StripeTestFailure("INVALID_STRIPE_SIGNATURE",400);
  const fields=header.split(",").map(value=>value.trim());
  const stamps=fields.filter(value=>value.startsWith("t=")).map(value=>value.slice(2));
  if(stamps.length!==1||!/^[0-9]{1,12}$/.test(stamps[0]!))throw new StripeTestFailure("INVALID_STRIPE_SIGNATURE",400);
  const ts=Number(stamps[0]);
  if(!Number.isSafeInteger(ts)||Math.abs(now-ts*1000)>300000)throw new StripeTestFailure("INVALID_STRIPE_SIGNATURE",400);
  const expected=createHmac("sha256",secret).update(stamps[0]!+".").update(raw).digest();
  const valid=fields.filter(value=>/^v1=[a-f0-9]{64}$/i.test(value)).some(value=>timingSafeEqual(expected,Buffer.from(value.slice(3),"hex")));
  if(!valid)throw new StripeTestFailure("INVALID_STRIPE_SIGNATURE",400);
}
const eventShape=z.object({id:z.string().regex(/^evt_[A-Za-z0-9_]{1,200}$/),type:z.string(),livemode:z.literal(false),
  account:z.never().optional(),data:z.object({object:z.object({object:z.string(),customer:z.string().regex(/^cus_[A-Za-z0-9_]{1,200}$/).optional()}).passthrough()})});
const allowed=new Set(["checkout.session.completed","checkout.session.async_payment_succeeded","customer.subscription.created","customer.subscription.updated","customer.subscription.deleted"]);
export async function stripeTestWebhookRequest(request:Request,db:Db,env:Record<string,string|undefined>=process.env,transport:typeof fetch=fetch,now=Date.now()){
  const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store"}});
  if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
  const cfg=stripeTestConfig(jazzBillingEnabled(env),env);
  if(!cfg)return json({error:"STRIPE_TEST_UNAVAILABLE"},503);
  if(new URL(request.url).origin!==cfg.origin||new URL(request.url).pathname!=="/patchboard-private/api/billing/webhook"||new URL(request.url).search)return json({error:"Not found"},404);
  try{
    const raw=await boundedStripeBody(request);
    verifyStripeTestSignature(raw,request.headers.get("stripe-signature"),cfg.webhookSecret,now);
    const parsed=eventShape.safeParse(JSON.parse(raw.toString("utf8")));
    if(!parsed.success)return json({error:"INVALID_STRIPE_EVENT"},400);
    const event=parsed.data;
    if(!allowed.has(event.type))return json({processed:false,reason:"IGNORED_EVENT"});
    const object=event.data.object,checkout=event.type.startsWith("checkout.");
    if(object.object!==(checkout?"checkout.session":"subscription")||!object.customer)return json({error:"INVALID_STRIPE_EVENT"},400);
    if(checkout&&!["paid","no_payment_required"].includes(String(object.payment_status)))return json({processed:false,reason:"PAYMENT_NOT_SETTLED"});
    const result=await reconcileStripeTestEvent(db,{eventId:event.id,fingerprint:createHash("sha256").update(raw).digest("hex"),customerId:object.customer},cfg,stripeTestProvider(cfg,transport));
    return json(result);
  }catch(error){
    if(error instanceof StripeTestFailure)return json({error:error.code},error.status);
    if(error instanceof SyntaxError)return json({error:"INVALID_STRIPE_EVENT"},400);
    return json({error:"STRIPE_RECONCILIATION_UNCONFIRMED"},503);
  }
}
