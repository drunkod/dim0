import test from "node:test";
import assert from "node:assert/strict";
import {DocumentParserError,documentParserCapabilities,parseConfiguredDocument,readBoundedPdf} from "../src/assistant-document-parser.ts";

const pdf=new TextEncoder().encode("%PDF-1.7 fixture");
const response=(pages)=>new Response(JSON.stringify({pages}),{headers:{"content-type":"application/json"}});

test("reports managed availability without exposing configured credentials",()=>{
  assert.deepEqual(documentParserCapabilities({SASH_AI_MISTRAL_OCR_KEY:"secret"}),{provider:"mistral",managed:true,byok:true});
  assert.deepEqual(documentParserCapabilities({}),{provider:"mistral",managed:false,byok:true});
});

test("managed discovery and dispatch agree on unusable configuration without contacting OCR",async()=>{
  let calls=0;
  const fetchImpl=async()=>{calls++;return response([{index:0,markdown:"unexpected"}])};
  for(const key of [undefined,"   ","split\nkey","split\rkey","two tokens","bad\0key","x".repeat(4097),"not-a-key-🔑"]){
    const env={SASH_AI_MISTRAL_OCR_KEY:key};
    assert.deepEqual(documentParserCapabilities(env),{provider:"mistral",managed:false,byok:true});
    await assert.rejects(()=>parseConfiguredDocument(pdf,{env,fetchImpl}),
      {status:503,message:"Document parsing is not configured"});
  }
  assert.equal(calls,0);
});

test("request credentials remain independent from managed discovery and never silently switch payers",async()=>{
  const env={SASH_AI_MISTRAL_OCR_KEY:"invalid\nconfig"};
  const valid={SASH_AI_MISTRAL_OCR_KEY:"  "+"x".repeat(4096)+"\n"};
  const sent=[];
  const fetchImpl=async(_url,init)=>{
    sent.push(new Headers(init.headers).get("authorization"));
    return response([{index:0,markdown:""},{index:1,markdown:"page two"}]);
  };
  assert.equal(documentParserCapabilities(valid).managed,true);
  const result=await parseConfiguredDocument(pdf,{env,providerKey:"  temporary  ",fetchImpl});
  assert.deepEqual(result.page_markdown,["","page two"]);
  await parseConfiguredDocument(pdf,{env:valid,fetchImpl});
  await assert.rejects(()=>parseConfiguredDocument(pdf,{env:valid,providerKey:"bad\nkey",fetchImpl}),
    {status:400,message:"Invalid provider key"});
  assert.deepEqual(sent,["Bearer temporary","Bearer "+"x".repeat(4096)]);
});

test("validates PDF bytes and returns contiguous page text",async()=>{
  const parsed=await parseConfiguredDocument(pdf,{env:{SASH_AI_MISTRAL_OCR_KEY:"managed"},fetchImpl:async(url,init)=>{
    assert.equal(url,"https://api.mistral.ai/v1/ocr");assert.equal(init.redirect,"error");
    return response([{index:0,markdown:"first"},{index:1,markdown:"second"}]);
  }});
  assert.deepEqual(parsed,{markdown:"first\n\nsecond",pages:2,page_markdown:["first","second"]});
  await assert.rejects(()=>parseConfiguredDocument(new TextEncoder().encode("nope"),{env:{SASH_AI_MISTRAL_OCR_KEY:"x"}}),DocumentParserError);
});

test("rejects malformed or empty OCR results with sanitized errors",async()=>{
  await assert.rejects(()=>parseConfiguredDocument(pdf,{env:{SASH_AI_MISTRAL_OCR_KEY:"secret"},fetchImpl:async()=>response([{index:1,markdown:"text"}])}),error=>error.status===502);
  await assert.rejects(()=>parseConfiguredDocument(pdf,{providerKey:"temporary",fetchImpl:async()=>response([{index:0,markdown:"  "}])}),error=>error.status===502);
});

test("reads only bounded PDF request bodies",async()=>{
  const body=new ReadableStream({start(controller){controller.enqueue(pdf);controller.close()}});
  assert.deepEqual(await readBoundedPdf(new Request("https://local.invalid",{method:"POST",body,duplex:"half"})),pdf);
  await assert.rejects(()=>readBoundedPdf(new Request("https://local.invalid",{method:"POST",body:"wrong"})),error=>error.status===400);
});
