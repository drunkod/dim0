import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {beginStripeTestCheckout,replaceExpiredStripeCheckout,readStripeBinding} from "../src/stripe-test-sessions.ts";
import {readJazzBillingSummary} from "../src/jazz-billing.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("expired checkout retirement preserves customer, rejects old keys and survives restart",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave69-checkout-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const a=uid(),b=uid(),origin="https://fixture.invalid";
  const config={secretKey:"sk_test_fixture",webhookSecret:"whsec_fixture",origin,prices:{basic:"price_basic",plus:"price_plus"}};
  const env={VITE_BILLING_ENABLED:"1",PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED:"1",PATCHBOARD_JAZZ_STRIPE_TEST_ENABLED:"1",STRIPE_SECRET_KEY:config.secretKey,STRIPE_WEBHOOK_SECRET:config.webhookSecret,STRIPE_PRICE_BASIC_MONTHLY:config.prices.basic,STRIPE_PRICE_PLUS_MONTHLY:config.prices.plus,APP_BASE_URL:origin};
  const customers=new Map(),sessions=new Map(),keys=new Map(),subscriptions=new Map();let failRead=false,loseCreate=false,held;
  const provider={
    async createCustomer(id,key){if(!customers.has(key))customers.set(key,"cus_"+id.replaceAll("-",""));return customers.get(key)},
    async createCheckout(input){if(!keys.has(input.key)){const id="cs_test_"+(sessions.size+1);keys.set(input.key,id);sessions.set(id,{id,customer:input.customerId,livemode:false,status:"open",url:"https://checkout.stripe.com/c/pay/"+id})}
      if(loseCreate){loseCreate=false;throw Error("response lost")}
      return structuredClone(sessions.get(keys.get(input.key)))},
    async readCheckout(id){if(failRead)throw Error("provider unavailable");const value=structuredClone(sessions.get(id));if(held){const barrier=held;held=undefined;barrier.enter();await barrier.wait}return value},
    async listSubscriptions(customer){return subscriptions.get(customer)??[]},
    async createPortal(){throw Error("unused")}
  };
  const begin=(account,key,plan="basic")=>beginStripeTestCheckout(server.db,account,plan,key,config,provider);
  const replace=(old,key,plan="plus")=>replaceExpiredStripeCheckout(server.db,a,plan,key,old,config,provider);
  const rejects=(promise,code)=>assert.rejects(promise,e=>e?.code===code);
  try{
    const first=await begin(a,"first"),other=await begin(b,"other");
    const beforeB=await readStripeBinding(server.db,b),beforeBilling=await readJazzBillingSummary(server.db,a,env);
    await rejects(replace("first","second"),"CHECKOUT_RECONCILIATION_REQUIRED");
    sessions.get(first.session_id).status="complete";
    await rejects(replace("first","second"),"CHECKOUT_RECONCILIATION_REQUIRED");
    sessions.get(first.session_id).status="expired";
    failRead=true;await assert.rejects(replace("first","second"),/provider unavailable/);failRead=false;
    await rejects(begin(a,"first"),"CHECKOUT_EXPIRED");
    const customer=(await readStripeBinding(server.db,a)).customerId;
    subscriptions.set(customer,[{customer,livemode:false,status:"active"}]);
    await rejects(replace("first","second"),"USE_BILLING_PORTAL");
    subscriptions.delete(customer);
    let enter,release;const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r);
    held={enter,wait};const stale=replace("first","competing");
    await entered;
    loseCreate=true;await assert.rejects(replace("first","second"),/response lost/);
    release();await rejects(stale,"CHECKOUT_INTENT_CONFLICT");
    assert.equal((await readStripeBinding(server.db,a)).checkoutRequestId,"second");
    const resumed=await replace("first","second");
    assert.equal((await begin(a,"second","plus")).session_id,resumed.session_id);
    await rejects(begin(a,"first"),"CHECKOUT_REQUEST_RETIRED");
    assert.equal(customers.size,2);assert.equal(sessions.size,3);
    assert.equal((await readStripeBinding(server.db,a)).customerId,customer);
    assert.deepEqual(await readStripeBinding(server.db,b),beforeB);
    assert.equal((await readJazzBillingSummary(server.db,a,env)).plan,beforeBilling.plan);
    await server.close();server=await open();
    await rejects(begin(a,"first"),"CHECKOUT_REQUEST_RETIRED");
    assert.equal((await replace("first","second")).session_id,resumed.session_id);
    assert.equal((await begin(b,"other")).session_id,other.session_id);
    sessions.get(resumed.session_id).status="expired";
    await rejects(replace("second","first"),"CHECKOUT_REQUEST_RETIRED");
    assert.equal((await server.db.all(app.accountStripeCheckoutRetirements.where({accountId:a}))).length,1);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
