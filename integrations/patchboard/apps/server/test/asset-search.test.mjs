import test from "node:test";
import assert from "node:assert/strict";
import {AssetSearchError,searchAssetImages} from "../src/asset-search.ts";

const env={UNSPLASH_ACCESS_KEY:"unsplash-test-key",SERPER_API_KEY:"serper-test-key",LINKUP_API_KEY:"linkup-test-key"};
function fixture(payload,status=200){
  const calls=[];
  const fetcher=async(url,init)=>{calls.push({url,init});return Response.json(payload,{status})};
  return {calls,fetcher,env};
}
test("Unsplash query, server key, resized photo and attribution",async()=>{
  const f=fixture({results:[{urls:{raw:"https://images.unsplash.com/photo-1?ixlib=test"},description:" A blue sky. ",user:{name:"A. Artist"}}]});
  assert.deepEqual(await searchAssetImages("blue sky","unsplash",5,f),[{url:"https://images.unsplash.com/photo-1?ixlib=test&w=600&h=400&fit=crop",description:"A blue sky. — Photo by A. Artist on Unsplash"}]);
  const {url,init}=f.calls[0];
  assert.equal(new URL(url).origin,"https://api.unsplash.com");
  assert.equal(new URL(url).searchParams.get("query"),"blue sky");
  assert.equal(new URL(url).searchParams.get("per_page"),"5");
  assert.equal(init.headers.Authorization,"Client-ID unsplash-test-key");
  assert.equal(init.redirect,"error");
});
test("Serper request shape, filtering and cap",async()=>{
  const f=fixture({images:[{imageUrl:"javascript:alert(1)"},{imageUrl:"https://img.example/1",title:"First"},{imageUrl:"https://img.example/2"}]});
  assert.deepEqual(await searchAssetImages("flowers","serper",1,f),[{url:"https://img.example/1",description:"First"}]);
  const {url,init}=f.calls[0];assert.equal(url,"https://google.serper.dev/images");
  assert.equal(init.headers["X-API-KEY"],"serper-test-key");
  assert.deepEqual(JSON.parse(init.body),{q:"flowers",num:1,tbs:"qdr:y",gl:"us"});
});
test("Linkup accepts images only and strips invalid URL schemes/credentials",async()=>{
  const f=fixture({results:[{type:"webpage",url:"https://example.com"},{type:"image",url:"https://img.example/1",name:"One"},{type:"image",url:"https://user:pass@img.example/2"}]});
  assert.deepEqual(await searchAssetImages("mountains","linkup",5,f),[{url:"https://img.example/1",description:"One"}]);
  const {url,init}=f.calls[0];assert.equal(url,"https://api.linkup.so/v1/search");
  assert.equal(init.headers.Authorization,"Bearer linkup-test-key");
  assert.deepEqual(JSON.parse(init.body),{q:"mountains",outputType:"searchResults",depth:"standard",includeImages:true});
});
test("missing key does not call provider",async()=>{
  const f=fixture({});f.env={};
  await assert.rejects(searchAssetImages("cats","unsplash",5,f),e=>e instanceof AssetSearchError&&e.status===503&&e.message==="Image search provider is not configured");
  assert.equal(f.calls.length,0);
});
test("provider failures and malformed responses cannot leak credentials or body",async()=>{
  for(const f of [fixture({error:"serper-test-key private detail"},502),fixture({unexpected:true})]){
    await assert.rejects(searchAssetImages("cats","serper",5,f),e=>e instanceof AssetSearchError&&e.status===502&&e.message==="Image search provider unavailable");
  }
});
