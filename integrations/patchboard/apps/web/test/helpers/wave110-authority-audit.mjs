import assert from "node:assert/strict";

// Source mapping is based on the original Python routers, not a claim that
// the request stack was recovered. Navigation documents are excluded because
// /boards and /chats are also legitimate client routes.
const legacyFamilies={
  boards:"Board REST adapters / useBoardSyncV2 / sharing",
  chats:"Legacy chat API / transcript store",
  users:"Legacy account/JWT/profile adapters",
  files:"Legacy upload / image cache",
  documents:"Legacy document API",
  finance:"Legacy trading data adapter",
  subscriptions:"Legacy topic/newsfeed adapters",
  billing:"Legacy billing adapter",
  "mini-app-state":"Legacy mini-app state adapter",
  "share-links":"Legacy sharing adapter",
  ai:"Legacy model service adapter",
  tools:"Legacy tool service adapter",
  utils:"Legacy utility adapter",
};
function classify(raw,method,resourceType,origin,legacyOrigin){
  const u=new URL(raw,origin);
  if(["data:","blob:"].includes(u.protocol))return null;
  const path=u.pathname.replace(/^\/(?:api(?:\/v\d+)?\/)/,"/");
  if(path.startsWith("/patchboard-")||path.startsWith("/.well-known/"))return null;
  const family=path.split("/")[1];
  if(resourceType==="document"&&method==="GET"&&u.origin===origin&&["boards","chats"].includes(family))return null;
  if(u.origin===legacyOrigin)return {route:legacyFamilies[family]?"/"+family:"[unknown legacy endpoint]",owningComponent:legacyFamilies[family]??"Unmapped legacy API caller"};
  if(legacyFamilies[family]&&(["fetch","xhr","websocket","eventsource"].includes(resourceType)||resourceType==="image"&&family==="files"||method!=="GET"&&method!=="HEAD"))
    return {route:"/"+family,owningComponent:legacyFamilies[family]};
  return null;
}
export function legacyAuthorityAudit({origin,legacyOrigin,phase,requiredRoutes}){
  const failures=[],canonical=new Map(),transcriptCanonical=new Map(),seenContexts=new WeakSet();
  const started=Date.now();let action=null;
  const add=(request,context,resourceType)=>{
    const u=new URL(request.url,origin),method=request.method;
    const failure=classify(u.href,method,resourceType,origin,legacyOrigin);
    if(failure){
      const path=u.pathname.replace(/^\/(?:api(?:\/v\d+)?\/)/,"/");
      const serviceMetadataRoute=method==="GET"&&["/ai/models","/utils/services","/utils/ping"].includes(path)?path:undefined;
      failures.push({phase:phase(),context,method,...failure,...(serviceMetadataRoute?{serviceMetadataRoute,elapsedMs:Date.now()-started,action}:{})});
      return true;
    }
    if(u.origin===origin&&u.pathname.startsWith("/patchboard-private/api/")){
      const route=u.pathname.replace(/^\/patchboard-private\/api\//,"").split("/");
      const family=route[0];
      // Never retain URL query, board/entity IDs, request/response bodies or credentials.
      const key=method+" "+family+(
        ["assistant","account","finance","canvas","billing","records"].includes(family)&&/^[a-z-]+$/.test(route[1]??"")?"/"+route[1]:"");
      canonical.set(key,(canonical.get(key)??0)+1);
      const exact=route.join("/");
      if(["boards/adopt","boards/adopt/reconcile","boards/adopt/verify-capture","boards/adopt/verify-documents","assistant/threads","assistant/threads/read","assistant/threads/mutate"].includes(exact)){
        const requestKey=method+" "+exact;
        transcriptCanonical.set(requestKey,(transcriptCanonical.get(requestKey)??0)+1);
      }
    }
    return false;
  };
  const attach=(context,label)=>{
    if(seenContexts.has(context))return;
    seenContexts.add(context);
    context.on("request",r=>add({url:r.url(),method:r.method()},label,r.resourceType()));
    context.on("page",p=>p.on("websocket",ws=>add({url:ws.url(),method:"GET"},label,"websocket")));
  };
  const report=()=>({cleanDisposableRoot:true,legacyOriginIsFixtureOnly:true,legacyBusinessServicesLaunched:false,
    firstUnexpected:failures[0]??null,unexpected:failures,canonicalBrowserRequests:Object.fromEntries([...canonical.entries()].sort(([a],[b])=>a.localeCompare(b))),
    transcriptCanonicalRequests:Object.fromEntries([...transcriptCanonical.entries()].sort(([a],[b])=>a.localeCompare(b)))});
  const assertCoverage=()=>{
    for(const key of requiredRoutes??["POST boards","GET canvas","POST assistant/threads","GET assistant/threads","GET finance/trading",
      "POST assets","GET assets","GET account/profile","PATCH account/preferences"])
      assert.ok(canonical.has(key),"Missing actual canonical route "+key);
  };
  const assertClean=()=>{
    assert.deepEqual(failures,[],"Legacy business endpoint used: "+JSON.stringify(failures[0]??null));
    assertCoverage();
  };
  return {attach,report,assertClean,assertCoverage,markAction:value=>{action=value}};
}
