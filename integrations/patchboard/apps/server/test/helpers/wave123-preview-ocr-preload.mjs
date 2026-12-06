import assert from "node:assert/strict";
import "./wave116-local-ocr-preload.mjs";
assert.equal(process.env.DIM0_WAVE123_PREVIEW_FIXTURE,"1");
assert.equal(process.env.PATCHBOARD_PRIVATE_DIM0_ONLY,"1");
assert.ok(process.env.PATCHBOARD_PRIVATE_ROOT);
assert.ok(new URL(process.env.PATCHBOARD_PRIVATE_ORIGIN).hostname.endsWith(".localhost"));
assert.equal(process.env.SASH_AI_LOCAL_TAVILY_PREVIEW,"1");
assert.notEqual(process.env.SASH_AI_LOCAL_TAVILY_SEARCH,"1");
assert.notEqual(process.env.SASH_AI_LOCAL_TAVILY_FETCH,"1");
assert.equal(process.env.TAVILY_API_KEY,"synthetic-wave123-server");
const original=globalThis.fetch;
let previews=0;
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.hostname==="api.tavily.com"){
    assert.equal(++previews,1,"Unexpected extra controlled preview provider request");
    assert.equal(url.href,"https://api.tavily.com/extract");
    assert.equal(init?.method,"POST");assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer synthetic-wave123-server");
    assert.deepEqual(JSON.parse(init.body),{urls:"https://example.com/wave123-preview",extract_depth:"basic"});
    return Response.json({results:[{url:"https://example.com/wave123-preview",title:"Amber observatory",raw_content:"Open on clear nights."}]});
  }
  return original(input,init);
};
