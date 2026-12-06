import assert from "node:assert/strict";

/** Count browser requests independently of provider response or tool callbacks. */
export function observeLocalPreviewRequests({page,origin,sourceUrl,deniedUrl}){
  const preview=[],unexpected=[],caps=[];
  const root=origin+"/patchboard-private/api/assistant-web/";
  const observed=r=>{
    const u=new URL(r.url()),method=r.method();
    if(u.href===root+"capabilities")caps.push({method,local:r.headers()["x-device-local-search"]==="1"});
    if(u.href===root+"preview")preview.push({method});
    if(method==="POST"&&/^\/patchboard-private\/api\/(?:assistant-web\/(?:search|fetch)|assistant-code|document-parser|assistant-local-document-parser|canvas(?:\/|$)|assistant\/threads)/.test(u.pathname))unexpected.push(u.pathname);
    if(u.hostname==="api.tavily.com"||u.hostname==="search.parallel.ai"||u.href===sourceUrl||u.href===deniedUrl)unexpected.push(u.hostname);
  };
  page.on("request",observed);
  return {
    assertDenied(){assert.deepEqual(preview,[]);assert.deepEqual(unexpected,[])},
    assertComplete(){assert.deepEqual(preview,[{method:"POST"}]);assert.deepEqual(unexpected,[]);assert.ok(caps.some(c=>c.method==="GET"&&c.local));return {previewPosts:1,unexpected,capabilityReads:caps.length}},
    close(){page.off("request",observed)},
  };
}
