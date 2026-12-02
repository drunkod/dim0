import test from "node:test";
import assert from "node:assert/strict";
import { fetchConfiguredWeb, previewConfiguredWeb, searchConfiguredWeb, WebServiceError, webServiceCapabilities } from "../src/assistant-web-services.ts";
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
test("reports only configured capabilities",()=>{
  assert.deepEqual(webServiceCapabilities({LINKUP_API_KEY:"fixture",TAVILY_API_KEY:"fixture"}),{search:["linkup","tavily"],fetch:true,preview:true});
});
for(const [engine,field,titleField,auth] of [["linkup","content","name","Authorization"],["tavily","content","title","Authorization"],["perplexity","snippet","title","Authorization"],["exa","text","title","x-api-key"]]){
  test("normalizes "+engine+" search",async()=>{
    const result=await searchConfiguredWeb("query",engine,{env:{[engine.toUpperCase()+"_API_KEY"]:"fixture"},fetcher:async(url,init)=>{
      assert.equal(new URL(url).protocol,"https:");assert.equal(init.redirect,"error");
      assert.equal(init.headers[auth],auth==="Authorization"?"Bearer fixture":"fixture");
      return response({results:[{url:"https://example.com",[titleField]:"Title",[field]:"passage"}]});
    }});
    assert.deepEqual(result,{answer:"",results:[{url:"https://example.com/",title:"Title",content:"passage"}]});
  });
}
test("disabled provider makes no request",async()=>{
  let calls=0;
  await assert.rejects(searchConfiguredWeb("q","tavily",{env:{},fetcher:async()=>{calls++;return response({})}}),e=>e instanceof WebServiceError&&e.status===503);
  assert.equal(calls,0);
});
test("quota and malformed responses fail explicitly",async()=>{
  await assert.rejects(searchConfiguredWeb("q","tavily",{env:{TAVILY_API_KEY:"fixture"},fetcher:async()=>response({},429)}),e=>e.status===429);
  await assert.rejects(searchConfiguredWeb("q","tavily",{env:{TAVILY_API_KEY:"fixture"},fetcher:async()=>response({results:{}})}),e=>e.status===502);
});
test("extracts the matching URL, rejects unsafe targets and mismatched results",async()=>{
  let calls=0;
  const opts={env:{TAVILY_API_KEY:"fixture"},fetcher:async(url,init)=>{
    calls++;assert.equal(url,"https://api.tavily.com/extract");
    assert.equal(JSON.parse(init.body).urls,"https://example.com/a");
    return response({results:[{url:"https://example.com/a",raw_content:"passage"}]});
  }};
  for(const url of ["http://127.0.0.1/","http://[::1]/","http://metadata.google.internal/","https://user:pass@example.com/"])await assert.rejects(fetchConfiguredWeb(url,opts),e=>e.status===400);
  assert.equal(calls,0);
  assert.deepEqual(await fetchConfiguredWeb("https://example.com/a",opts),{url:"https://example.com/a",title:null,text:"passage"});
  await assert.rejects(fetchConfiguredWeb("https://example.com/a",{...opts,fetcher:async()=>response({results:[{url:"https://example.com/b",raw_content:"other"}]})}),e=>e.status===502);
});

test("preview uses the configured extraction service once and preserves the source URL",async()=>{
  let calls=0;
  const fetcher=async(url,init)=>{
    calls++;assert.equal(url,"https://api.tavily.com/extract");assert.equal(init.redirect,"error");
    assert.equal(JSON.parse(init.body).urls,"https://example.com/a");
    return response({results:[{url:"https://example.com/a",title:"Fixture title",raw_content:"x".repeat(900)}]});
  };
  assert.equal(webServiceCapabilities({}).preview,false);
  await assert.rejects(previewConfiguredWeb("https://example.com/a",{env:{},fetcher}),e=>e.status===503);
  await assert.rejects(previewConfiguredWeb("http://127.0.0.1/",{env:{TAVILY_API_KEY:"fixture"},fetcher}),e=>e.status===400);
  assert.equal(calls,0);
  assert.deepEqual(await previewConfiguredWeb("https://example.com/a",{env:{TAVILY_API_KEY:"fixture"},fetcher}),{
    url:"https://example.com/a",title:"Fixture title",description:"x".repeat(500),
  });
  assert.equal(calls,1);
});
