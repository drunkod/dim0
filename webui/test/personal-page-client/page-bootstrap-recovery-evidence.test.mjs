import assert from "node:assert/strict";
import test from "node:test";
import {verifyBootstrapRecoveryTrace} from "./page-bootstrap-recovery-evidence.mjs";
const loc=(extra={})=>({accountId:"A",boardId:"board",noteId:"note",layerId:null,...extra});
const activate=(generation=1,extra={})=>({kind:"activate",generation,...loc(extra)});
const me=(generation=1,accountId="A")=>({kind:"me",generation,accountId,signedIn:true});
const start=(id="first",generation=1,extra={})=>({kind:"bootstrap-start",id,generation,...loc(extra)});
const receipt=(extra={})=>({...loc(extra),lifetimeId:"life",membershipEpoch:"epoch"});
const result=(status,id="first",extra={})=>({kind:"bootstrap-result",id,status,...(status===200?{binding:receipt(extra)}:{})});
const accept=(id="first",generation=1,extra={})=>({kind:"binding-accept",id,generation,...receipt(extra)});
const read=(generation=1,extra={})=>({kind:"read-start",generation,...receipt(extra)});
const hide={kind:"visibility",visible:false},show={kind:"visibility",visible:true};
const begin=[activate(),me(),start()];
const recover=[hide,show,activate(2),me(2),start("fresh",2),result(200,"fresh"),accept("fresh",2),read(2)];
for(const status of [502,503,504]){
 test(status+" unavailable then fresh visible revalidation",()=>verifyBootstrapRecoveryTrace([...begin,result(status),...recover]));
 test(status+" cannot grant personal binding",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(status),accept()]),/non-success/));
 test(status+" cannot start read before revalidation",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(status),read()]),/before/));
}
test("hidden bootstrap rejected",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(503),hide,start("hidden")]),/visible/));
test("hidden read rejected even after earlier success",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(200),accept(),read(),hide,read()]),/before/));
test("show alone cannot restart bootstrap",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(503),hide,show,start("fresh")]),/visible/));
test("new visible activation needs fresh me",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(503),hide,show,activate(2),start("fresh",2)]),/revalidated/));
test("old generation cannot reactivate",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(503),hide,show,activate()]),/generation/));
test("late old response may be observed then discarded",()=>verifyBootstrapRecoveryTrace([...begin,hide,show,activate(2),me(2),start("fresh",2),result(200,"first"),result(200,"fresh"),accept("fresh",2),read(2)]));
test("late old response cannot establish new binding",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,hide,show,activate(2),me(2),start("fresh",2),result(200,"first"),accept("first",2)]),/obsolete/));
test("hidden late response cannot reopen binding",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,hide,result(200),accept()]),/obsolete/));
test("old success cannot overwrite newer accepted binding",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,hide,show,activate(2),me(2),start("fresh",2),result(200,"fresh"),accept("fresh",2),read(2),result(200,"first"),accept("first",2)]),/obsolete/));
test("fresh me must match captured account",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([activate(),me(1,"B")]),/account drift/));
for(const [field,value] of Object.entries({accountId:"B",boardId:"board2",noteId:"note2",layerId:"folder"})){
 test(field+" drift in receipt cannot bind",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(200,"first",{[field]:value}),accept()]),/locator drift/));
 test(field+" new verified activation succeeds",()=>{const extra={[field]:value};verifyBootstrapRecoveryTrace([...begin,result(503),hide,show,activate(2,extra),me(2,extra.accountId??"A"),start("fresh",2,extra),result(200,"fresh",extra),accept("fresh",2,extra),read(2,extra)])});
}
test("read membership must match authorized receipt",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,result(200),accept(),{...read(),membershipEpoch:"old"}]),/drift/));
test("superseded bootstrap in same activation cannot overwrite",()=>assert.throws(()=>verifyBootstrapRecoveryTrace([...begin,start("fresh"),result(200,"fresh"),accept("fresh"),read(),result(200),accept()]),/obsolete/));
