import assert from "node:assert/strict";
import test from "node:test";
import {verifyPersonalVersionTrace} from "./page-version-evidence.mjs";
const b=(extra={})=>({accountId:"A",boardId:"board",noteId:"note",layerId:null,lifetimeId:"life",membershipEpoch:"epoch",...extra});
const activate=(binding=b(),generation=1)=>({kind:"activate",binding,generation});
const apply=(version,binding=b(),projectionFingerprint="rules-v"+version,generation=1)=>({kind:"apply",version,binding,projectionFingerprint,generation});
const response=(version,binding=b())=>({kind:"response",version,binding});
const hide={kind:"visibility",visible:false},show={kind:"visibility",visible:true},off={kind:"deactivate"};
test("same binding increasing and equal versions",()=>verifyPersonalVersionTrace([activate(),apply(8),apply(9),apply(9)]));
test("reproduced 9 → hide → reopen → 8 is rejected",()=>assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),hide,show,response(8),apply(8)]),/regressed/));
test("stale 8 response after reopen may be discarded",()=>verifyPersonalVersionTrace([activate(),apply(9),hide,show,response(8),response(10),apply(10)]));
test("deactivate/reactivate same binding keeps high-water",()=>assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),off,activate(),apply(8)]),/regressed/));
test("hidden apply rejected",()=>assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),hide,response(10),apply(10)]),/outside/));
for(const [field,value] of Object.entries({membershipEpoch:"new-epoch",lifetimeId:"new-life",accountId:"B",boardId:"another",noteId:"another-note",layerId:"folder"})){
 test(field+" creates independent watermark",()=>{const newB=b({[field]:value});verifyPersonalVersionTrace([activate(),apply(9),off,activate(newB),apply(0,newB)])});
 test(field+" old binding cannot apply",()=>{const newB=b({[field]:value});assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),activate(newB),response(10),apply(10)]),/outside/)});
}
test("root null and omission are same watermark",()=>{const without=b();delete without.layerId;assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),activate(without),apply(8,without)]),/regressed/)});
test("A B A retains A watermark",()=>{const bb=b({accountId:"B"});assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),activate(bb),apply(0,bb),activate(),apply(8)]),/regressed/)});
for(const version of [-1,0.5,NaN,Number.MAX_SAFE_INTEGER+1])
 test("reject invalid version "+String(version),()=>assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(version)]),/invalid/));
test("reject incomplete binding",()=>assert.throws(()=>verifyPersonalVersionTrace([activate(b({membershipEpoch:""}))]),/complete/));
test("response does not itself commit watermark",()=>verifyPersonalVersionTrace([activate(),response(9),response(8),apply(8),apply(9)]));
test("same-version divergent rules rejected",()=>assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),apply(9,b(),"other-rules")]),/diverged/));
test("same durable binding across new generation retains watermark",()=>assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),off,activate(b(),2),apply(8,b(),"rules-v8",2)]),/regressed/));
test("old-generation higher version is rejected after reopen",()=>assert.throws(()=>verifyPersonalVersionTrace([activate(),apply(9),hide,show,activate(b(),2),response(10),apply(10)]),/outside/));
test("fresh-generation newer version is accepted",()=>verifyPersonalVersionTrace([activate(),apply(9),hide,show,activate(b(),2),apply(10,b(),"rules-v10",2)]));
