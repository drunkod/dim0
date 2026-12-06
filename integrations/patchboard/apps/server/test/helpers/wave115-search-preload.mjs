import assert from "node:assert/strict";
assert.equal(process.env.DIM0_WAVE115_SEARCH_FIXTURE,"1");
assert.equal(process.env.PATCHBOARD_PRIVATE_DIM0_ONLY,"1");
assert.ok(process.env.PATCHBOARD_PRIVATE_ROOT);
assert.ok(new URL(process.env.PATCHBOARD_PRIVATE_ORIGIN).hostname.endsWith(".localhost"));
assert.equal(process.env.SASH_AI_LOCAL_TAVILY_SEARCH,"1");
assert.equal(process.env.TAVILY_API_KEY,"synthetic-wave115-server");
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.hostname==="api.tavily.com"){
    assert.equal(url.href,"https://api.tavily.com/search");
    assert.equal(init?.method,"POST");assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer synthetic-wave115-server");
    const body=JSON.parse(init.body);
    assert.deepEqual(body,{query:body.query,max_results:10,search_depth:"advanced",auto_parameters:true});
    if(body.query==="Wave115 quota fixture")return Response.json({},{status:429});
    assert.equal(body.query,"Wave115 configured source");
    return Response.json({results:[{url:"https://example.com/wave115-source",title:"Wave115 fixture source",content:"Verified configured provider passage."}]});
  }
  if(url.hostname==="localhost"||url.hostname==="127.0.0.1"||url.hostname.endsWith(".localhost"))return original(input,init);
  throw Error("Unexpected non-loopback provider request in Wave115 fixture");
};
