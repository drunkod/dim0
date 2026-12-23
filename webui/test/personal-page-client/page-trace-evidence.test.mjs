import assert from "node:assert/strict";
import test from "node:test";
import {verifyPageTrace} from "./page-trace-evidence.mjs";
const active=(g=1,extra={})=>({kind:"activate",generation:g,accountId:"A",boardId:"board",noteId:"note",layerId:null,...extra});
const start=(id="q",g=1,extra={})=>({...active(g,extra),kind:"start",id});
const e=(kind,id="q",extra={})=>({kind,id,...extra});
const ok=(id="q")=>e("response",id,{ok:true});
const hide={kind:"visibility",visible:false},show={kind:"visibility",visible:true};
const good=(g=1,extra={})=>[start("fresh",g,extra),ok("fresh"),e("finish","fresh"),e("commit","fresh")];
test("visible current response commits",()=>verifyPageTrace([active(),...good()]));
test("hide abort, delayed response not committed, then fresh show",()=>verifyPageTrace([active(),start(),hide,e("abort"),ok(),e("finish"),show,...good()]));
test("hidden start rejected",()=>assert.throws(()=>verifyPageTrace([active(),hide,start()])));
test("delayed response cannot commit after hide/show",()=>assert.throws(()=>verifyPageTrace([active(),start(),hide,e("abort"),ok(),show,e("commit")])));
test("hide requires observed abort",()=>assert.throws(()=>verifyPageTrace([active(),start(),hide,ok(),e("finish")])));
for(const [field,value] of Object.entries({accountId:"B",boardId:"other",noteId:"other-note",layerId:"folder"})){
 test(field+" change aborts old request and accepts fresh",()=>verifyPageTrace([active(),start(),active(2,{[field]:value}),e("abort"),ok(),...good(2,{[field]:value})]));
 test(field+" stale late commit rejected",()=>assert.throws(()=>verifyPageTrace([active(),start(),active(2,{[field]:value}),e("abort"),ok(),e("commit")])));
 test(field+" cannot change under same generation",()=>assert.throws(()=>verifyPageTrace([active(),active(1,{[field]:value})])));
}
test("unchanged activation permits same request",()=>verifyPageTrace([active(),start(),active(),ok(),e("finish"),e("commit")]));
test("overlap rejected",()=>assert.throws(()=>verifyPageTrace([active(),start(),start("other")])));
test("root null and omission normalize",()=>{const a=active();delete a.layerId;verifyPageTrace([a,...good()])});
test("failed response cannot commit",()=>assert.throws(()=>verifyPageTrace([active(),start(),e("response","q",{ok:false}),e("finish"),e("commit")])));
test("stale completed response cannot commit after hide",()=>assert.throws(()=>verifyPageTrace([active(),start(),ok(),e("finish"),hide,show,e("commit")])));
test("stale start rejected",()=>assert.throws(()=>verifyPageTrace([active(2),start()])));
