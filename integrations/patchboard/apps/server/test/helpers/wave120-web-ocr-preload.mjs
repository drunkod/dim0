import assert from "node:assert/strict";
import "./wave116-local-ocr-preload.mjs";
assert.equal(process.env.DIM0_WAVE120_WEB_FIXTURE,"1");
assert.equal(process.env.PATCHBOARD_PRIVATE_DIM0_ONLY,"1");
assert.ok(process.env.PATCHBOARD_PRIVATE_ROOT);
assert.ok(new URL(process.env.PATCHBOARD_PRIVATE_ORIGIN).hostname.endsWith(".localhost"));
assert.equal(process.env.SASH_AI_LOCAL_TAVILY_SEARCH,"1");
assert.equal(process.env.SASH_AI_LOCAL_TAVILY_FETCH,"1");
assert.equal(process.env.TAVILY_API_KEY,"synthetic-wave120-server");
const original=globalThis.fetch;
const source={url:"https://example.com/wave120-cited-source",title:"Wave120 fixture source",content:"Search snippet; extraction has a different passage."};
const passage="The cobalt observatory opens only on clear nights.";
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.hostname==="api.tavily.com"){
    assert.equal(init?.method,"POST");assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer synthetic-wave120-server");
    const body=JSON.parse(init.body);
    if(url.href==="https://api.tavily.com/search"){
      assert.deepEqual(body,{query:"Wave120 cited source",max_results:10,search_depth:"advanced",auto_parameters:true});
      return Response.json({results:[source]});
    }
    assert.equal(url.href,"https://api.tavily.com/extract");
    assert.deepEqual(body,{urls:source.url,extract_depth:"basic"});
    return Response.json({results:[{url:source.url,title:source.title,raw_content:passage}]});
  }
  // Existing Wave116 controlled OCR fixture handles only the exact Mistral
  // endpoint and loopback; all other external traffic fails closed.
  return original(input,init);
};
