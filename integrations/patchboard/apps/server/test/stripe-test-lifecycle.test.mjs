import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid,createHmac} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {stripeTestSessionRequest} from "../src/stripe-test-sessions.ts";
import {stripeTestWebhookRequest} from "../src/stripe-test-webhook.ts";
import {readJazzBillingSummary} from "../src/jazz-billing.ts";
import {readAccountDeletionPreflight} from "../src/account-adapters/account-deletion-preflight.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("test-only Stripe sessions and signed notifications reconcile current Jazz entitlements exactly once",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave68-stripe-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const a=uid(),b=uid(),origin="https://fixture.invalid",secret="whsec_fixture",now=Date.now(),seconds=Math.floor(now/1000);
  const env={VITE_BILLING_ENABLED:"1",PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED:"1",PATCHBOARD_JAZZ_STRIPE_TEST_ENABLED:"1",STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:secret,STRIPE_PRICE_BASIC_MONTHLY:"price_basic",STRIPE_PRICE_PLUS_MONTHLY:"price_plus",APP_BASE_URL:origin};
  const calls=[],customers=new Map(),checkout=new Map(),subscriptions=new Map();let loseCustomer=true,held;
  const transport=async(raw,options)=>{
    const u=new URL(raw);assert.equal(u.origin,"https://api.stripe.com");assert.equal(options.headers.Authorization,"Bearer sk_test_fixture");
    const form=Object.fromEntries(new URLSearchParams(options.body)),key=options.headers["Idempotency-Key"];
    calls.push({path:u.pathname,form,key});
    if(u.pathname==="/v1/customers"){
      const account=form["metadata[user_uid]"];assert.ok([a,b].includes(account));assert.ok(key);
      if(!customers.has(key))customers.set(key,{id:account===a?"cus_A":"cus_B",livemode:false,metadata:{user_uid:account}});
      if(loseCustomer){loseCustomer=false;throw Error("fixture response lost")}
      return Response.json(customers.get(key));
    }
    if(u.pathname==="/v1/checkout/sessions"&&options.method==="POST"){
      assert.equal(form.customer,form.client_reference_id===a?"cus_A":"cus_B");assert.equal(form["line_items[0][price]"],form.client_reference_id===a?"price_plus":"price_basic");
      assert.equal(form.success_url,origin+"/settings/billing?checkout=success");
      if(!checkout.has(form.customer))checkout.set(form.customer,{id:form.customer==="cus_A"?"cs_test_A":"cs_test_B",customer:form.customer,livemode:false,status:"open",url:"https://checkout.stripe.com/c/pay/fixture_"+form.customer});
      return Response.json(checkout.get(form.customer));
    }
    if(u.pathname.startsWith("/v1/checkout/sessions/"))return Response.json([...checkout.values()].find(s=>s.id===u.pathname.split("/").at(-1)));
    if(u.pathname==="/v1/billing_portal/sessions")return Response.json({customer:form.customer,livemode:false,url:"https://billing.stripe.com/p/session/fixture_"+form.customer});
    if(u.pathname==="/v1/subscriptions"){
      const customer=u.searchParams.get("customer"),snapshot=structuredClone(subscriptions.get(customer)??[]);
      if(held&&customer==="cus_A"){const barrier=held;held=undefined;barrier.entered();await barrier.wait}
      return Response.json({data:snapshot,has_more:false});
    }
    throw Error("Unexpected fake provider route "+u.pathname);
  };
  const action=(id,resource,body,flags=env,expected=id)=>stripeTestSessionRequest(new Request(origin+"/patchboard-private/api/billing/"+resource,{method:"POST",headers:{origin,"x-expected-account-id":expected,"content-type":"application/json"},body:JSON.stringify(body)}),server.db,id,flags,transport);
  const event=(id,object,type="customer.subscription.updated",flags=env,invalid=false)=>{
    const body=JSON.stringify({id,type,livemode:false,data:{object}}),sig=createHmac("sha256",secret).update(seconds+"."+body).digest("hex");
    return stripeTestWebhookRequest(new Request(origin+"/patchboard-private/api/billing/webhook",{method:"POST",headers:{"stripe-signature":"t="+seconds+",v1="+(invalid?"0".repeat(64):sig)},body}),server.db,flags,transport,now);
  };
  const sub=(status,cancel=false,price="price_plus")=>({id:"sub_A",customer:"cus_A",livemode:false,status,cancel_at_period_end:cancel,cancel_at:null,items:{data:[{price:{id:price},current_period_start:seconds-100,current_period_end:seconds+100}]}});
  const summary=(id,time=now,flags=env)=>readJazzBillingSummary(server.db,id,flags,time);
  try{
    assert.equal((await action(a,"checkout-session",{request_id:"a",plan:"plus"},{...env,PATCHBOARD_JAZZ_STRIPE_TEST_ENABLED:"0"})).status,503);
    assert.equal((await action(a,"checkout-session",{request_id:"a",plan:"plus"},{...env,STRIPE_SECRET_KEY:"sk_live_fixture"})).status,503);
    assert.equal((await action(a,"checkout-session",{request_id:"a",plan:"plus"},env,b)).status,403);
    assert.equal(calls.length,0);
    assert.equal((await action(a,"checkout-session",{request_id:"a",plan:"plus"})).status,502);
    const ca=await action(a,"checkout-session",{request_id:"a",plan:"plus"});assert.equal(ca.status,200);assert.equal((await ca.json()).session_id,"cs_test_A");
    const cb=await action(b,"checkout-session",{request_id:"b",plan:"basic"});assert.equal(cb.status,200);assert.equal((await cb.json()).session_id,"cs_test_B");
    assert.equal(customers.size,2);assert.equal(checkout.size,2);
    assert.equal((await action(a,"checkout-session",{request_id:"new",plan:"plus"})).status,409);
    assert.equal((await action(a,"checkout-session",{request_id:"a",plan:"basic"})).status,409);
    assert.equal((await action(a,"checkout-session",{request_id:"a",plan:"plus"})).status,200);
    assert.equal(calls.filter(c=>c.path==="/v1/checkout/sessions").length,2);
    const portal=await action(b,"portal-session",{request_id:"portalB"});assert.equal(portal.status,200);assert.match((await portal.json()).portal_url,/cus_B$/);
    assert.equal((await summary(a)).plan,"free");assert.equal((await summary(b)).plan,"free");
    const object={object:"subscription",customer:"cus_A",id:"sub_A",status:"active"};
    subscriptions.set("cus_A",[sub("active")]);
    const count=calls.length;
    assert.equal((await event("evt_invalid",object,undefined,env,true)).status,400);
    assert.equal((await event("evt_unpaid",{object:"checkout.session",customer:"cus_A",payment_status:"unpaid"},"checkout.session.completed")).status,200);
    assert.equal(calls.length,count);assert.equal((await summary(a)).plan,"free");
    const active=await event("evt_active",object);assert.equal(active.status,200);assert.equal((await active.json()).revision,1);
    assert.equal((await summary(a)).plan,"plus");assert.equal((await summary(a)).owned_board_limit,null);
    assert.equal((await summary(b)).owned_board_limit,5);
    assert.equal((await action(a,"checkout-session",{request_id:"a",plan:"plus"})).status,409);
    assert.ok((await readAccountDeletionPreflight(server.db,a)).blockers.includes("BILLING_REQUIRES_RESOLUTION"));
    subscriptions.set("cus_A",[sub("active",true)]);
    assert.equal((await event("evt_cancel",{...object,cancel_at_period_end:true})).status,200);
    assert.equal((await summary(a,seconds*1000+100000)).plan,"free");assert.equal((await summary(a,seconds*1000+100000)).owned_board_limit,5);
    let enter,release;const entered=new Promise(resolve=>enter=resolve),wait=new Promise(resolve=>release=resolve);
    held={entered:enter,wait};const older=event("evt_delayed",object);await entered;
    subscriptions.set("cus_A",[sub("canceled")]);
    const newer=await event("evt_deleted",{...object,status:"canceled"},"customer.subscription.deleted");assert.equal(newer.status,200);
    release();assert.equal((await older).status,200);assert.equal((await summary(a)).plan,"free");
    const late=await event("evt_late_created",object,"customer.subscription.created");assert.equal(late.status,200);assert.equal((await summary(a)).plan,"free");
    const before=await server.db.one(app.accountBillingStates.where({id:a}));
    await server.close();server=await open();
    const beforeReplay=calls.length;const replay=await event("evt_active",object);assert.equal(replay.status,200);assert.equal((await replay.json()).replayed,true);
    assert.equal(calls.length,beforeReplay);assert.deepEqual(await server.db.one(app.accountBillingStates.where({id:a})),before);
    assert.equal((await event("evt_active",{...object,changed:true})).status,409);
    assert.equal((await summary(a,now,{})).billing_enabled,false);assert.equal((await summary(a,now,{})).owned_board_limit,null);
    assert.equal((await summary(b)).plan,"free");assert.equal((await server.db.all(app.accountStripeEvents.where({accountId:b}))).length,0);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
