import { setTimeout as sleep } from "node:timers/promises";
import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const APP="4c96a49e8547609da3b7e27de30031b65b879a68";
const TREE="9fbd97da4635b95f19d0d7316bff6aa98b7db7db";
const VENDOR="2344536054f9164ca5d1670c270d299049ee233e";
const PATCHED_TREE="3413c038cf8ed974dc38cc8dc7ff6d6a6226a51b";
const PAGE="page:personalize";
const ORIGIN="http://127.0.0.1:49157";
const ROOT=ORIGIN+"/patchboard-auth";
let RESOURCE;
const RETURN="http://127.0.0.1:49158/callback";
const [checkoutArg, entryArg, hash, chunk, chunkHash]=process.argv.slice(2);
let step="provenance";
const seen=new Error("fixture invariant failed");
function ok(value,label) { if (!value) { step=label; throw seen; } }
const singleton=(xs,value)=>Array.isArray(xs)&&xs.length===1&&xs[0]===value;
const digest=(value)=>createHash("sha256").update(value).digest("base64url");
const nativeImport=(p)=>import(pathToFileURL(p).href);
const git=(cwd,...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
const uuid=(n)=>"00000000-0000-4000-8000-"+n.toString(16).padStart(12,"0");
const json=(response)=>response.json().catch(()=>({}));

async function main() {
  ok(process.env.NODE_ENV==="test","synthetic fixture requires NODE_ENV=test");
  const loopbackFetch=globalThis.fetch;
  globalThis.fetch=async()=>{ step="unexpected external fetch denied"; throw seen; };
  ok(checkoutArg&&entryArg&&/^[a-f0-9]{64}$/.test(hash??"")&&/^[A-Za-z0-9._-]+[.]mjs$/.test(chunk??"")&&
    /^[a-f0-9]{64}$/.test(chunkHash??""),"required: checkout, provider entry/hash and patched runtime chunk/hash");
  const checkout=realpathSync(checkoutArg);
  const entry=realpathSync(entryArg);
  const vendorRoot=dirname(dirname(dirname(dirname(entry))));
  ok(entry===join(vendorRoot,"packages/oauth-provider/dist/index.mjs"),"expected isolated oauth-provider dist entry");
  ok(git(checkout,"rev-parse","HEAD")===APP&&git(checkout,"rev-parse","HEAD^{tree}")===TREE,"exact DIM0 checkout");
  const loopbackFile="integrations/patchboard/apps/server/src/community-view/personal-page-mcp-save-loopback.ts";
  const allowed=new Set(["docs/review/personal-page-private-demo-loopback/run-fixture.mjs", "integrations/patchboard/apps/server/src/community-view/canonical-page.ts", "integrations/patchboard/apps/server/src/community-view/personal-page-binding.test.ts", "integrations/patchboard/apps/server/src/community-view/personal-page-binding.ts", "integrations/patchboard/apps/server/src/community-view/personal-page-browser-http.ts", "integrations/patchboard/apps/server/src/community-view/personal-page-mcp-save-loopback.ts", "integrations/patchboard/apps/server/test/helpers/personal-page-browser-loopback-entry.mjs", "integrations/patchboard/apps/server/test/personal-page-browser-loopback.native.test.mjs"]);
  ok(git(checkout,"diff","--name-only",APP).split("\n").filter(Boolean).every(name=>allowed.has(name)),"only exact isolated pilot source changes are allowed");
  ok(git(checkout,"hash-object",join(checkout,loopbackFile))!==git(checkout,"rev-parse",APP+":"+loopbackFile),
    "isolated combined loopback overlay must be applied");
  ok(git(vendorRoot,"rev-parse","HEAD")===VENDOR,"exact upstream vendor checkout");
  ok(!git(vendorRoot,"diff","--cached","--name-only",PATCHED_TREE)&&!git(vendorRoot,"diff","--name-only"),"exact staged vendor pre-mint source tree");
  ok(createHash("sha256").update(readFileSync(join(dirname(entry),chunk))).digest("hex")===chunkHash,"patched runtime chunk SHA256");
  ok(createHash("sha256").update(readFileSync(entry)).digest("hex")===hash,"provider dist entry SHA256");
  ok(JSON.parse(readFileSync(join(vendorRoot,"packages/oauth-provider/package.json"))).version==="1.7.1","provider version");
  const req=createRequire(entry);
  const authRuntime=realpathSync(req.resolve("better-auth"));
  const runtimeRoot=join(vendorRoot,"packages/better-auth");
  ok(relative(runtimeRoot,authRuntime).startsWith("dist/"),"same-workspace Better Auth runtime");
  ok(JSON.parse(readFileSync(join(runtimeRoot,"package.json"))).version==="1.7.1","Better Auth version");
  const coreFromProvider=realpathSync(req.resolve("@better-auth/core/context"));
  const coreFromAuth=realpathSync(createRequire(authRuntime).resolve("@better-auth/core/context"));
  ok(coreFromProvider===coreFromAuth,"same physical Better Auth core instance");
  const {oauthProvider}=await nativeImport(entry);
  const {betterAuth}=await nativeImport(authRuntime);
  const {jwt,testUtils}=await nativeImport(req.resolve("better-auth/plugins"));
  const {getMigrations}=await nativeImport(req.resolve("better-auth/db/migration"));
  const {verifyJwsAccessToken}=await nativeImport(req.resolve("better-auth/oauth2"));
  const app=(p)=>nativeImport(join(checkout,"integrations/patchboard/apps/server/src",p));
  const {installGrantAdmissionLedger,admitVerifiedMcpGrant}=await app("account-adapters/grant-admission.ts");
  const {readBoundSession}=await app("private-auth/session-timestamps.ts");
  const {createPageGrantActivation}=await app("private-auth/page-oauth-grant-activation.ts");
  const {createPageBearerAuthority}=await app("private-auth/page-oauth-bearer-authority.ts");
  const {installPageConsentAdapter}=await app("private-auth/page-oauth-consent-adapter.ts");
  const {installPageGrantOriginSidecar,createPageGrantOriginSidecar}=await app("private-auth/page-oauth-grant-origin.ts");
  const {createPageTwoPhaseApproval}=await app("private-auth/page-oauth-approval-phases.ts");
  const appRoot=join(checkout,"integrations/patchboard/apps/server");
  const schemaRoot=join(checkout,"integrations/patchboard/packages/jazz-schema");
  const appReq=createRequire(join(appRoot,"package.json"));
  for (const [file, blob] of Object.entries({
      "jazz.generated.ts":"08df167cb2227369c9410428437cf4fefb4329ba",
      "jazz.app.json":"c7376a190e11db7651ed48d9df4dd89751777ed7",
      "private.permissions.json":"391fff2d43a018b437f48ff661b725992b8a25c7"}))
    ok(git(checkout,"hash-object",join(schemaRoot,file))===blob,"exact witness schema "+file);
  const scopeUrl=pathToFileURL(join(appRoot,"src")+"/").href;
  const hooks=registerHooks({resolve(spec,ctx,next){
    if(ctx.parentURL?.startsWith(scopeUrl)&&spec==="@patchboard/jazz-schema")
      return {url:pathToFileURL(join(schemaRoot,"jazz.generated.ts")).href,shortCircuit:true};
    return next(spec,ctx);
  }});
  const sdkClient=realpathSync(appReq.resolve("@modelcontextprotocol/sdk/client/index.js"));
  ok(JSON.parse(readFileSync(join(dirname(sdkClient),"../../../package.json"))).version==="1.29.0","exact MCP SDK");
  const {Client}=await nativeImport(sdkClient);
  const {StreamableHTTPClientTransport}=await nativeImport(appReq.resolve("@modelcontextprotocol/sdk/client/streamableHttp.js"));
  const jazzEntry=realpathSync(appReq.resolve("jazz-tools/backend"));
  let jazzPkg=dirname(jazzEntry);
  while (jazzPkg!==dirname(jazzPkg) && !jazzPkg.endsWith("/node_modules/jazz-tools")) jazzPkg=dirname(jazzPkg);
  ok(JSON.parse(readFileSync(join(jazzPkg,"package.json"))).version==="2.0.0-beta.5","exact native Jazz runtime version");
  const napiPkg=dirname(realpathSync(createRequire(join(jazzPkg,"package.json")).resolve("jazz-napi")));
  ok(JSON.parse(readFileSync(join(napiPkg,"package.json"))).version==="2.0.0-beta.5","exact normal Jazz Node addon");
  process.env.JAZZ_APP_DIR=schemaRoot;
  const {createJazz,sqlite}=await nativeImport(jazzEntry);
  const {app:jazzApp}=await nativeImport(join(schemaRoot,"jazz.generated.ts"));
  const permissions=JSON.parse(readFileSync(join(schemaRoot,"private.permissions.json")));
  const {jazzCanvasStorageId}=await app("canvas-entity-service.ts");
  const {readCurrentCanonicalPageLifetime,readVerifiedPersonalPageBinding}=await app("community-view/personal-page-binding.ts");
  const {createPagePersonalizationWriteFence}=await app("account-adapters/personal-page-write-fence.ts");
  const {createNativePersonalPageSave}=await app("personal-page-native-save.ts");
  const {openPersonalPageSaveLoopbackPilot,PERSONAL_PAGE_SAVE_PILOT_PATH,PRIVATE_PAGE_DEMO_LOOPBACK_FLAG}=await app("community-view/personal-page-mcp-save-loopback.ts");
  const {PERSONAL_PAGE_BROWSER_BOOTSTRAP_PATH,PERSONAL_PAGE_BROWSER_READ_PATH,PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER}=await app("community-view/personal-page-browser-http.ts");
  const {installJazzMemberDirectory,rememberJazzMemberIdentity}=await app("private-auth/member-directory.ts");
  const {createTestOnlyBrowserPageLoopbackEntry}=await nativeImport(join(appRoot,"test/helpers/personal-page-browser-loopback-entry.mjs"));
  const {PERSONAL_PAGE_SAVE_TOOL}=await app("community-view/personal-page-mcp-save.ts");
  const {personalSettingsId}=await app("personal-page-jazz-storage.ts");
  const {createPageReadBearerHost}=await app("private-auth/page-read-bearer-host.ts");

  const {disconnectAfterMcpWritesDrain}=await app("account-adapters/grant-write-drain.ts");
  const root=mkdtempSync(join(tmpdir(),"dim0-native-verified-mcp-save-"));
  const database=join(root,"auth.sqlite");
  let DB, observer, nativeJazz, pilot, mountedFixture, cookieFixture, fixtureMe;
  try {
    step="pilot explicitly off without opt-in or injectable host";
    ok(!(await openPersonalPageSaveLoopbackPilot(()=>undefined)),"without caller enable it cannot listen");
    ok(!(await openPersonalPageSaveLoopbackPilot(undefined,{enabled:true})),"without trusted host resolver it cannot listen");
    const enableName="DIM0_NATIVE_PAGE_MCP_SAVE_PILOT";
    ok(process.env[enableName]==="1","launcher opt-in flag explicitly required");
    delete process.env[enableName];
    try{ok(!(await openPersonalPageSaveLoopbackPilot(()=>undefined,{enabled:true})),"unset environment flag keeps pilot off");}
    finally{process.env[enableName]="1";}
    ok(process.env[PRIVATE_PAGE_DEMO_LOOPBACK_FLAG]==="1","combined Cookie / MCP test flag explicitly required");
    pilot=await openPersonalPageSaveLoopbackPilot(resource=>resource===RESOURCE?mountedFixture:undefined,{
      enabled:true,resolveVerifiedCookieRead:origin=>origin===new URL(RESOURCE).origin?cookieFixture:undefined,
      resolveFixtureMe:request=>fixtureMe?.(request),
    });
    ok(!!pilot,"NODE_ENV=test and DIM0_NATIVE_PAGE_MCP_SAVE_PILOT=1 required");
    RESOURCE=pilot.resource;
    ok(new URL(RESOURCE).hostname==="127.0.0.1"&&new URL(RESOURCE).pathname===PERSONAL_PAGE_SAVE_PILOT_PATH,"isolated ephemeral loopback only");
    const inert=await loopbackFetch(RESOURCE,{method:"POST",headers:{authorization:"Bearer absent"}});
    ok(inert.status===404,"listener without injected verified authority never opens the tool");
    const noCookieHost=await loopbackFetch(new URL(PERSONAL_PAGE_BROWSER_READ_PATH,RESOURCE));
    ok(noCookieHost.status===404,"cannot open Cookie GET before server injection");
    DB=new DatabaseSync(database);
    DB.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=1000;");
    const context=new AsyncLocalStorage();
    const browserFixture={codeCalls:0,trace:[]};
    const exchangeState={attempts:0,reads:0,issuedClaims:0,lastProof:null};
    let authority, account, owner, board, pageUuid, selection, originStore, discovery;
    const tally=()=>[
      observer.prepare("SELECT count(*) n FROM verification").get().n,
      observer.prepare("SELECT count(*) n FROM patchboard_page_original_consent").get().n,
      observer.prepare("SELECT count(*) n FROM patchboard_page_grant_provider_origin").get().n,
      observer.prepare("SELECT count(*) n FROM patchboard_oauth_grant").get().n
    ];
    let ba, adapter, first;
    const runNative=(request)=>{
      const url=new URL(request.url);
      const allowed=new Map([[ROOT+"/oauth2/register","POST"],[ROOT+"/oauth2/authorize","GET"],
        [ROOT+"/oauth2/consent","POST"],[ROOT+"/oauth2/token","POST"],[ROOT+"/jwks","GET"]]);
      ok(url.origin===ORIGIN && allowed.get(url.origin+url.pathname)===request.method,
        "only known in-process fixture endpoints permitted");
      return ba.handler(request);
    };
    const responseUrl=async (response)=>{
      const target=response.headers.get("location")??(await json(response)).url;
      ok(typeof target==="string","native OAuth response redirect shape "+response.status);
      return new URL(target,ORIGIN);
    };
    const bridge={
      currentVerifiedContext:()=>context.getStore()?.phase ?? null,
      completeVerifiedApproval:async ()=>{
        const attempt=context.getStore();
        if (!attempt?.request || attempt.called) return {kind:"no-code"};
        attempt.called=true;
        const response=await runNative(attempt.request);
        if (!attempt.proof) return {kind:"no-code"};
        return {kind:"deferred-exact-page-code",proof:attempt.proof,response};
      },
    };
    const readActiveProof=async (input)=>{
      if (DB.isTransaction || input.resource!==RESOURCE || !singleton(input.authorizedScopes,PAGE) ||
          !singleton(input.effectiveScopes,PAGE) || !singleton(input.authorizedResources,RESOURCE) ||
          !singleton(input.effectiveResources,RESOURCE) || input.providerWillMintRefresh!==false) return null;
      const original=originStore.readOriginalPageConsent(input.ref);
      const b=original?.binding;
      if (!original || b.ref!==input.ref || b.subject!==input.subject || b.client!==input.client ||
          b.resource!==input.resource || original.sessionId!==input.sessionId ||
          original.sessionCreatedAtMs!==input.sessionCreatedAtMs) return null;
      const evidence=await authority.readCanonicalEvidence(b.account,{board:b.board,layerId:b.layerId,page:b.page});
      if (!evidence || evidence.members[0]?.id!==b.membershipEpoch ||
          evidence.activeLifetimes[0]?.lifetimeId!==b.lifetimeId) return null;
      const committed=originStore.readOriginalPageConsent(input.ref);
      const session=readBoundSession(DB,input.sessionId,input.subject,Date.now());
      const row=observer.prepare("SELECT grant_version,revoked_at_ms FROM patchboard_oauth_grant WHERE id=? AND user_id=? AND client_id=? AND board_id=?").get(b.ref,b.subject,b.client,b.board);
      if (!committed || !session || session.createdAt!==input.sessionCreatedAtMs || row?.grant_version!==1 || row.revoked_at_ms!==null)
        return null;
      return Object.freeze({ref:b.ref,subject:b.subject,client:b.client,sessionId:input.sessionId,
        sessionCreatedAtMs:session.createdAt,resource:b.resource,grantVersion:1,
        expiresAtMs:Math.min(session.expiresAt,committed.expiresAtMs)});
    };
    const activateFromProvider=async input=>{
      exchangeState.attempts++;
      ok(Object.isFrozen(input)&&input.phase==="verified-normalized-initial-code"&&
        input.grantType==="authorization_code"&&input.family==="page","native verified pre-mint context");
      const session=readBoundSession(DB,input.sessionId,input.subject,Date.now());
      if (!session || session.createdAt!==input.sessionCreatedAtMs) return null;
      const activate=createPageGrantActivation(DB,RESOURCE,{enabled:true,authority:{
        verifiedInitialCode:()=>input,
        async readLiveBinding(original) {
          const e=await authority.readCanonicalEvidence(original.account,{board:original.board,layerId:original.layerId,page:original.page});
          if (!e || e.members[0]?.id!==original.membershipEpoch ||
              e.activeLifetimes[0]?.lifetimeId!==original.lifetimeId) return null;
          return original; // The pinned native Jazz branch just validated the exact original Page and membership.
        },
      }});
      const result=await activate();
      if (!result) return null;
      exchangeState.lastProof=await readActiveProof(input);
      return exchangeState.lastProof;
    };
    const vendor=oauthProvider({
      loginPage:"/fixture/login",
      consentPage:"/fixture/consent",
      scopes:[PAGE],
      grantTypes:["authorization_code"],
      allowDynamicClientRegistration:true,
      allowUnauthenticatedClientRegistration:false,
      clientRegistrationRequirePKCE:true,
      clientRegistrationAllowedScopes:[PAGE],
      resources:[RESOURCE],
      clientRegistrationAllowedResources:[RESOURCE],
      enforcePerClientResources:true,
      codeExpiresIn:120,accessTokenExpiresIn:600,
      customAccessTokenClaims:async ({referenceId,user})=>{
        exchangeState.issuedClaims++;
        const claim=exchangeState.lastProof;
        if(!claim || claim.ref!==referenceId || claim.subject!==user?.id) throw seen;
        return {patchboard_grant_id:referenceId}; // exact app claim shape, guarded here by the first activation.
      },
      verifiedInitialPageIssuance:{
        resource:RESOURCE,
        activateInitialPageGrant:activateFromProvider,
        async readActivePageGrant(input) {
          exchangeState.reads++;
          return readActiveProof(input);
        },
      },
      verifiedAuthorizeDecision(input) {
        if (!Object.isFrozen(input) || !singleton(input.requestedScopes,PAGE) ||
            !singleton(input.effectiveScopes,PAGE) || !singleton(input.resources,RESOURCE) ||
            input.pkceMethod!=="S256" || input.explicitScopes!==true || input.redirectUri!==RETURN)
          return "deny";
        const attempt=context.getStore();
        if (attempt?.capture===true) attempt.verifiedInput=input;
        return "require-explicit-consent";
      },
      verifiedExplicitConsent:{
        consumeExactApproval(input) {
          const attempt=context.getStore();
          ok(attempt?.request && Object.isFrozen(input),"native consent supplies provider verified input");
          const proof=adapter.consumeExactApproval(input);
          if (proof) {
            ok(proof.verified.sessionId===input.sessionId&&proof.verified.flowId===input.flowId,"exact provider flow and session at consume");
            browserFixture.trace.push("consume");
          }
          return proof;
        },
        async readPendingApproval(approval) {
          ok(JSON.stringify(tally())===JSON.stringify(first),"before verification, no verification or app-side rows");
          const ref=approval.referenceId;
          const rows=observer.prepare("SELECT userId,clientId,scopes,resources FROM oauthConsent WHERE referenceId=?").all(ref);
          ok(rows.length===1&&rows[0].userId===approval.verified.subject&&rows[0].clientId===approval.verified.clientId&&
            singleton(JSON.parse(rows[0].scopes),PAGE)&&singleton(JSON.parse(rows[0].resources),RESOURCE),
            "native OAuth consent already committed to observer");
          const pending=await adapter.readPendingApproval(approval);
          if (pending) browserFixture.trace.push("pending");
          return pending;
        },
        async commitStoredApproval(evidence) {
          browserFixture.codeCalls++;
          const attempt=context.getStore();
          ok(attempt?.request && Object.isFrozen(evidence),"native workspace passes frozen storage witness");
          const counts=tally();
          ok(counts[0]===first[0]+1&&counts[1]===first[1]&&counts[2]===first[2]&&counts[3]===first[3],
            "committed verification visible before app records");
          const stored=observer.prepare("SELECT value FROM verification WHERE id=?").get(evidence.verificationRecordId);
          const storedValue=stored&&JSON.parse(stored.value);
          ok(storedValue?.type==="authorization_code"&&storedValue.referenceId===evidence.approval.referenceId&&
            storedValue.sessionId===evidence.approval.verified.sessionId&&storedValue.query?.scope===PAGE,
            "exact observed native verification payload");
          browserFixture.trace.push("native-stored");
          const result=await adapter.commitStoredApproval(evidence);
          if (result===evidence) {
            const post=tally();
            ok(post[0]===first[0]+1&&post[1]===first[1]+1&&post[2]===first[2]+1&&post[3]===first[3],
              "original plus origin committed before native code response");
            attempt.proof=evidence;
            browserFixture.trace.push("app-stored");
          }
          return result;
        },
      },
    });
    ba=betterAuth({
      baseURL:ORIGIN,basePath:"/patchboard-auth",secret:randomBytes(48).toString("base64url"),
      trustedOrigins:[ORIGIN],database:DB,emailAndPassword:{enabled:false},rateLimit:{enabled:false},
      logger:{disabled:true},telemetry:{enabled:false},session:{expiresIn:120},plugins:[jwt({jwt:{issuer:ROOT}}),testUtils(),vendor],
    });
    step="native SQLite migration";
    const {runMigrations}=await getMigrations(ba.options);
    await runMigrations();
    DB.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
    installGrantAdmissionLedger(DB);
    installPageConsentAdapter(DB);
    installPageGrantOriginSidecar(DB);
    observer=new DatabaseSync(database,{readOnly:true});
    const {test}=await ba.$context;
    const knownUser=await test.saveUser(test.createUser({email:"consent-fixture@dim0.invalid",name:"Synthetic Page Viewer"}));
    const {session,user,headers}=await test.login({userId:knownUser.id});
    ok(user.id===knownUser.id && !!headers.get("cookie"),"native test-only signed session");
    const knownUserB=await test.saveUser(test.createUser({email:"consent-fixture-b@dim0.invalid",name:"Synthetic Page Viewer B"}));
    const nativeViewerB=await test.login({userId:knownUserB.id});
    ok(nativeViewerB.user.id!==user.id&&nativeViewerB.session.id!==session.id&&!!nativeViewerB.headers.get("cookie"),
      "two separately signed native fixture sessions");
    step="pinned Jazz local backend ready";
    nativeJazz=await createJazz({app:jazzApp,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
    const db=nativeJazz.db;
    account=await nativeJazz.createAccountFor(user.id);
    const accountB=await nativeJazz.createAccountFor(nativeViewerB.user.id);
    owner=await nativeJazz.createAccountFor("isolated-fixture-third-organizer");
    ok(new Set([account,accountB,owner]).size===3&&
      [account,accountB,owner].every(id=>/^[a-f0-9-]{36}$/.test(id)),"native Jazz verified accounts distinct");
    board=uuid(3);pageUuid=uuid(4);
    const lifetime=uuid(6), cardId=uuid(7).replaceAll("-",""), epochA=uuid(5), epochB=uuid(8);
    selection={board,layerId:null,page:pageUuid.replaceAll("-","")};
    // Authorized synthetic account mapping only, not the bootstrap lane's implementation.
    installJazzMemberDirectory(DB);
    rememberJazzMemberIdentity(DB,account,user.id);
    rememberJazzMemberIdentity(DB,accountB,nativeViewerB.user.id);
    const subjects=new Map([[user.id,account],[nativeViewerB.user.id,accountB]]);
    const epochs=new Map([[account,epochA],[accountB,epochB]]);
    fixtureMe=async request=>{
      const session=await ba.api.getSession({headers:request.headers});
      const accountId=session&&subjects.get(session.user.id);
      return accountId?{accountId}:undefined;
    };
    const scopeFor=who=>({accountId:who,boardId:board,layerId:null,pageId:selection.page,
      membershipEpoch:epochs.get(who),lifetimeId:lifetime});
    const rowsFor=who=>jazzApp.pagePersonalSettings.where({id:personalSettingsId(scopeFor(who))});
    step="canonical fixture Board Card Page settings generations durable";
    const seed=await db.serializableTransaction(async tx=>{
      tx.insert(jazzApp.boards,{title:"Isolated Board",ownerId:owner,visibility:"private"},{id:board});
      for (const [who,epoch] of epochs) tx.insert(jazzApp.boardMembers,{boardId:board,userId:who,role:"viewer"},{id:epoch});
      const note=(id,label,content)=>({
        boardId:board,kind:"node",version:1,updatedBy:owner,
        payload:{id,graphUid:board,type:"note",version:1,style:{type:"text"},label:{markdown:label},content:{markdown:content}},
      });
      tx.insert(jazzApp.canvasEntities,note(cardId,"Fixture Card","Fixture body"),{id:jazzCanvasStorageId(cardId)});
      tx.insert(jazzApp.canvasEntities,note(selection.page,"DIM0 Community Page",JSON.stringify({
        template:"cards",blocks:[{blockId:"fixture-block",entityId:cardId,fields:["title","text"]}],
      })),{id:pageUuid});
      tx.insert(jazzApp.pageConfigLifetimes,{boardId:board,configEntityId:pageUuid,lifetimeId:lifetime,active:true},{id:uuid(9)});
      for(const [who,version,hideOptionalDescription,meetingPlace] of [[account,4,true,"first"],[accountB,9,false,"normal"]]){
        const b=scopeFor(who);
        tx.insert(jazzApp.pagePersonalSettings,{accountId:who,boardId:board,pageId:selection.page,
          membershipEpoch:b.membershipEpoch,lifetimeId:lifetime,version,hideOptionalDescription,meetingPlace},{id:personalSettingsId(b)});
      }
      return true;
    });
    await seed.wait({timeoutMs:10000});
    ok((await db.one(rowsFor(account)))?.version===4&&(await db.one(rowsFor(accountB)))?.version===9,
      "separate native settings rows are committed");
    originStore=createPageGrantOriginSidecar(DB,RESOURCE,{enabled:true,provider:{verifiedFreshApproval:()=>null}});
    ok(!!originStore,"published original-grant reader");
    discovery=await ba.api.getOAuthServerConfig();
    ok(discovery.issuer===ROOT && discovery.token_endpoint===ROOT+"/oauth2/token" &&
      discovery.jwks_uri===ROOT+"/jwks","native discovery matches exact issuer/token/JWKS fixture paths");
    authority={
      verifiedAccountForSubject:async who=>subjects.get(who)??null,
      async readCanonicalEvidence(who,picked) {
        try{
          if(!epochs.has(who)||picked.board!==board||picked.page!==selection.page||picked.layerId!==null)return null;
          const basis=await db.serializableTransaction(async tx=>{
            const verified=await readVerifiedPersonalPageBinding(tx,{...scopeFor(who),expectedLifetimeId:lifetime});
            const b=await tx.one(jazzApp.boards.where({id:verified.boardId}));
            const deleted=await tx.one(jazzApp.boardDeletionReceipts.where({id:verified.boardId}));
            const members=await tx.all(jazzApp.boardMembers.where({boardId:verified.boardId,userId:who}));
            const activeLifetimes=await tx.all(jazzApp.pageConfigLifetimes.where({boardId:verified.boardId,
              configEntityId:verified.configEntityId,active:true}));
            return b?{canonical:{account:who,board:verified.boardId,page:verified.pageId,layerId:verified.layerId},
              board:{...b,deleted:!!deleted},members,activeLifetimes}:null;
          });
          await basis.wait({timeoutMs:10_000});
          return basis.value;
        }catch(e){if(e===seen)throw e;console.error("CANONICAL "+(e?.name??"Error"));return null;}
      },
    };
    adapter=createPageTwoPhaseApproval(DB,RESOURCE,authority,{enabled:true,bridge});
    ok(!!adapter,"test-only app adapter available");
    const req=(url,method="GET",body,sessionHeaders=headers)=>{
      const h=new Headers(sessionHeaders);h.set("accept","application/json");h.set("origin",ORIGIN);
      if (body!==undefined) h.set("content-type","application/json");
      return new Request(url,{method,headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})});
    };
    step="native registration";
    const registered=await runNative(req(ROOT+"/oauth2/register","POST",{
      redirect_uris:[RETURN],token_endpoint_auth_method:"none",application_type:"native",
      grant_types:["authorization_code"],response_types:["code"],scope:PAGE,resources:[RESOURCE],
    }));
    const reg=await json(registered);
    ok(registered.ok&&typeof reg.client_id==="string"&&reg.scope===PAGE,
      "native Page-only client registration "+registered.status+" "+safeError(reg.error));
    async function approvedCode(identity={user,session,headers}) {
      const {user,session,headers}=identity;
      first=tally();
      browserFixture.trace=[];
      browserFixture.codeCalls=0;
      const requestContext={capture:true};
      const verifier=randomBytes(32).toString("base64url");
      const query=new URLSearchParams({
        response_type:"code",client_id:reg.client_id,redirect_uri:RETURN,scope:PAGE,resource:RESOURCE,
        code_challenge_method:"S256",code_challenge:digest(verifier),
        state:randomBytes(24).toString("base64url"),
      });
      const authorization=await context.run(requestContext,()=>runNative(req(ROOT+"/oauth2/authorize?"+query,"GET",undefined,headers)));
      const prompt=await responseUrl(authorization);
      ok(prompt.origin===ORIGIN&&prompt.pathname==="/fixture/consent"&&!prompt.searchParams.has("code")&&
        prompt.searchParams.has("sig")&&!!requestContext.verifiedInput,"native signed prompt before any code");
      // In this standalone fixture only, selection receives the exact continuation
      // generated in the same process by the observed successful native authorize.
      // Nothing from an incoming caller is used to attest the bridge. Native POST
      // owns HMAC verification and independently supplies the same protected flow.
      const wire=prompt.search.slice(1);
      const marker=prompt.searchParams.get("_ba_verified_consent");
      const flow=/^([A-Za-z0-9]{40})\.(\d{10})$/.exec(marker??"");
      ok(!!flow && JSON.stringify(tally())===JSON.stringify(first),"protected flow marker and no pre-consent persistence");
      const trusted=requestContext.verifiedInput;
      ok(trusted.sessionId===session.id&&trusted.subject===user.id&&trusted.clientId===reg.client_id,"provider authorize saw exact signed session/resource");
      const verified=Object.freeze({
        flowId:flow[1],expiresAtMs:Number(flow[2])*1000,subject:trusted.subject,sessionId:trusted.sessionId,
        sessionCreatedAtMs:trusted.sessionCreatedAtMs,clientId:trusted.clientId,redirectUri:trusted.redirectUri,
        scopes:trusted.requestedScopes,resources:trusted.resources,
      });
      const start=await context.run({phase:{phase:"selection",verified}},()=>adapter.prepare(selection));
      const attempt={phase:{phase:"decision",verified,decision:"approve"},
        request:req(ROOT+"/oauth2/consent","POST",{accept:true,scope:PAGE,oauth_query:wire},headers)};
      let approval;
      try { approval=await context.run(attempt,()=>adapter.finish(start.ticket)); }
      catch (error) {
        // Only status markers, never the consent URL, cookies, code, or body.
        if (error!==seen) step="native approved resume rejected before deferred release ("+browserFixture.trace.join(",")+")";
        throw error;
      }
      const returned=await responseUrl(approval.response);
      const code=returned.searchParams.get("code");
      ok(approval.kind==="accepted"&&returned.origin+returned.pathname===RETURN&&
        returned.searchParams.get("state")===query.get("state")&&typeof code==="string"&&code.length>0&&
        !returned.searchParams.has("access_token")&&!returned.searchParams.has("refresh_token"),
        "exact code returned without tokens after app commit");
      const verification=observer.prepare("SELECT identifier,id FROM verification WHERE id=?").get(attempt.proof.verificationRecordId);
      ok(verification?.identifier===digest(code),"returned code matches exact stored hash");
      ok(browserFixture.trace.join(",")==="consume,pending,native-stored,app-stored","approved consent stage order");
      const after=tally();
      ok(browserFixture.codeCalls===1&&after[0]===first[0]+1&&after[1]===first[1]+1&&after[2]===first[2]+1&&after[3]===first[3],
        "one native verification plus two app rows, no active grant");
      const again={phase:{phase:"decision",verified,decision:"approve"},
        request:req(ROOT+"/oauth2/consent","POST",{accept:true,scope:PAGE,oauth_query:wire},headers)};
      let repeatDenied=false;
      try { await context.run(again,()=>adapter.finish(start.ticket)); }
      catch (error) { repeatDenied=/PAGE_(FIRST_CONSENT|TWO_PHASE_APPROVAL)_UNAVAILABLE/.test(error?.message??""); }
      ok(repeatDenied&&!again.called&&JSON.stringify(tally())===JSON.stringify(after),"exact approval repeat does not release another code");
      return {code,verifier, ref:attempt.proof.approval.referenceId};
    }
    function exchange({code,verifier}) {
      return runNative(new Request(discovery.token_endpoint,{method:"POST",
        headers:{accept:"application/json","content-type":"application/x-www-form-urlencoded"},
        body:new URLSearchParams({grant_type:"authorization_code",code,code_verifier:verifier,
          client_id:reg.client_id,redirect_uri:RETURN,resource:RESOURCE})}));
    }
    const verifierOptions={verifyOptions:{issuer:discovery.issuer,audience:RESOURCE},
      jwksFetch:async()=>{
        const response=await runNative(new Request(discovery.jwks_uri,{headers:{accept:"application/json"}}));
        ok(response.ok,"native in-process JWKS response");
        return json(response);
      },
    };
    const initial=await approvedCode();
    step="native initial Page S256 token exchange";
    const exchanged=await exchange(initial);
    const credential=await json(exchanged);
    ok(exchanged.ok&&typeof credential.access_token==="string"&&credential.access_token.split(".").length===3&&
      credential.token_type?.toLowerCase()==="bearer"&&credential.scope===PAGE&&
      Number.isSafeInteger(credential.expires_at)&&Number.isSafeInteger(credential.expires_in)&&credential.expires_in>0&&
      !("refresh_token" in credential)&&!("id_token" in credential),
      "native Page JWT response shape "+exchanged.status+" "+safeError(credential.error));
    ok(exchangeState.attempts===1&&exchangeState.reads===2&&exchangeState.issuedClaims===1,"exactly one activation, two live mint rechecks and one signed claim");
    const verified=await verifyJwsAccessToken(credential.access_token,verifierOptions);
    const proof=exchangeState.lastProof;
    ok((verified.aud===RESOURCE||singleton(verified.aud,RESOURCE))&&verified.iss===discovery.issuer&&
      verified.sub===user.id&&verified.client_id===reg.client_id&&verified.azp===reg.client_id&&verified.sid===session.id&&
      verified.scope===PAGE&&verified.patchboard_grant_id===initial.ref&&
      verified.exp===credential.expires_at&&verified.exp===Math.floor(proof.expiresAtMs/1000),
      "native issuer JWKS signature and exact Page lineage, scope, audience and hard expiry");
    const verifyResource=async (request,cb,options)=>{
      try {
        const bearer=request.headers.get("authorization");
        if (!bearer?.startsWith("Bearer ") || options.resource!==RESOURCE || !singleton(options.requiredScopes,PAGE))
          return new Response(null,{status:401});
        const claims=await verifyJwsAccessToken(bearer.slice(7),verifierOptions);
        if (claims.scope!==PAGE) return new Response(null,{status:403});
        return cb(request,claims);
      } catch { return new Response(null,{status:401}); }
    };
    const checkPage=createPageBearerAuthority({database:DB,resource:RESOURCE,verifyResource,
      readOriginalPageConsent:originStore.readOriginalPageConsent},{enabled:true});
    const pageRequest=()=>new Request(RESOURCE,{headers:{authorization:"Bearer "+credential.access_token}});
    const permit=await checkPage(pageRequest());
    ok(permit?.grantId===initial.ref&&permit.grantVersion===1&&permit.pageId===selection.page,
      "published Page bearer checks admit only exact active grant");
    const boardAdmission=admitVerifiedMcpGrant(DB,{id:initial.ref,userId:user.id,clientId:reg.client_id,boardId:board},
      new Set(verified.scope.split(" ")));
    ok(boardAdmission===null&&observer.prepare("SELECT count(*) n FROM patchboard_mcp_admission").get().n===0,
      "Page JWT cannot admit Board or create Board receipt");
    step="native exchange for separate Viewer B";
    const initialB=await approvedCode(nativeViewerB);
    const exchangedB=await exchange(initialB);
    const credentialB=await json(exchangedB);
    ok(exchangedB.ok&&typeof credentialB.access_token==="string"&&credentialB.scope===PAGE&&
      !("refresh_token" in credentialB)&&!("id_token" in credentialB),"Viewer B obtains independent native Page JWT");
    const verifiedB=await verifyJwsAccessToken(credentialB.access_token,verifierOptions);
    ok(exchangeState.attempts===2&&exchangeState.reads===4&&exchangeState.issuedClaims===2,
      "exactly two native activations and two live provider checks per initial token");
    ok(verifiedB.sub===nativeViewerB.user.id&&verifiedB.sid===nativeViewerB.session.id&&
      verifiedB.patchboard_grant_id===initialB.ref&&initialB.ref!==initial.ref,"Viewer B exact subject, session and grant");

    const routeOrigin=new URL(RESOURCE).origin;
    const canonicalRows=new Map();
    for(const [who,epoch] of epochs)canonicalRows.set(who,await db.one(jazzApp.boardMembers.where({id:epoch})));
    // Exact fixture-owned synchronous port, as in the published Cookie Node
    // test; no user input determines admission. Native Read independently
    // verifies current membership, Page, lifetime twice and checks session.
    cookieFixture=createTestOnlyBrowserPageLoopbackEntry({enabled:true,publicOrigin:routeOrigin,database:DB,jazz:db,
      getSession:input=>ba.api.getSession(input),
      verifyCanonicalDelivery({binding,admitted}){
        const row=canonicalRows.get(binding.accountId);
        return !!row&&binding.boardId===board&&binding.pageId===selection.page&&binding.layerId===null&&
          binding.lifetimeId===lifetime&&binding.membershipEpoch===row.id&&
          admitted.membershipEpoch===row.id&&admitted.roleVersion===row.roleVersion&&admitted.role===row.role;
      },
    });
    ok(!!cookieFixture,"published exact same-origin Cookie Node adapter (fixture-owned synchronous port)");
    const cookieUrl=new URL(PERSONAL_PAGE_BROWSER_READ_PATH,routeOrigin);
    cookieUrl.searchParams.set("board_id",board);cookieUrl.searchParams.set("page_id",selection.page);
    const getCookie=(signed,expected,extra={})=>{
      const cookie=signed?.get("cookie");
      return loopbackFetch(cookieUrl,{headers:{origin:routeOrigin,"sec-fetch-site":"same-origin",
        [PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER]:expected,...(cookie?{cookie}:{}),...extra}});
    };
    async function expectedCookie(signed,who,version,hideOptionalDescription,meetingPlace){
      const res=await getCookie(signed,who), found=await json(res);
      ok(res.status===200&&res.headers.get("cache-control")==="no-store"&&res.headers.get("set-cookie")===null&&
        res.headers.get("vary")?.includes(PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER)&&
        found?.membershipEpoch===epochs.get(who)&&found.lifetimeId===lifetime&&found.version===version&&
        found.rules?.hideOptionalDescription===hideOptionalDescription&&found.rules.meetingPlace===meetingPlace,
        "same-origin Cookie returns only this permitted account's canonical Page view");
    }
    const readBoardSource=async()=>JSON.stringify({
      board:await db.one(jazzApp.boards.where({id:board})),
      content:(await db.all(jazzApp.canvasEntities.where({boardId:board}))).sort((a,b)=>a.id.localeCompare(b.id)),
    });
    const sharedBefore=await readBoardSource();
    step="combined Cookie path independently defaults off and does not inherit bearer";
    delete process.env[PRIVATE_PAGE_DEMO_LOOPBACK_FLAG];
    try{ok((await getCookie(headers,account)).status===404,"combined Cookie mount off without flag");}
    finally{process.env[PRIVATE_PAGE_DEMO_LOOPBACK_FLAG]="1";}
    const wrongCookie=await getCookie(nativeViewerB.headers,account);
    const bearerNotCookie=await getCookie(null,account,{authorization:"Bearer "+credential.access_token});
    const cookieNotBearer=await loopbackFetch(RESOURCE,{method:"POST",headers:{cookie:headers.get("cookie")}});
    ok(wrongCookie.status===404&&bearerNotCookie.status===404&&cookieNotBearer.status===404,
      "separate same-origin Cookie/MCP authority; account precondition never selects identity");
    if (process.env.DIM0_TEST_PAGE_COOKIE_BOOTSTRAP !== "1") {
      await expectedCookie(headers,account,4,true,"first");
      await expectedCookie(nativeViewerB.headers,accountB,9,false,"normal");
    }

    const pageAuth=createPageReadBearerHost({jazz:db,ledger:DB,resource:RESOURCE,verifiedOrigin:originStore,verifyResource,enabled:true});
    ok(pageAuth&&!pageAuth.provider.save,"native Page bearer/canonical read authority has no implicit Save");
    let loseAck=false, revokeAfter=false;
    const saveDb={async serializableTransaction(run){
      const ret=await db.serializableTransaction(run);
      return {value:ret.value,async wait(opts){await ret.wait(opts);if(loseAck)throw Error("synthetic transport loss after durable native acknowledgement");}};
    }};
    const fence=createPagePersonalizationWriteFence(DB,{resource:RESOURCE,
      matchesOriginalGrantLocked(g){
        // Detached exact issuer/origin reader, not a Board fallback or body auth.
        // This live reader rejects Pending as well. This pilot does not test the
        // admitted-before-Pending continuation policy of the full host.
        const original=originStore.readOriginalPageConsent(g.grantId), b=original?.binding;
        return !!b && b.ref===g.grantId && b.resource===RESOURCE && b.subject===g.subjectId &&
          b.client===g.clientId && b.account===g.binding.accountId && b.board===g.binding.boardId &&
          b.page===g.binding.pageId && b.layerId===g.binding.layerId && b.lifetimeId===g.binding.lifetimeId &&
          b.membershipEpoch===g.binding.membershipEpoch && singleton(g.tokenScopes,PAGE);
      },
      isDefinitiveJazzRejection(){return false;}, // not used for a witnessed attempt
    },{enabled:true});
    const save=createNativePersonalPageSave(saveDb,fence,{async resolveCanonicalPageInTransaction(tx,t){
      const p=await readCurrentCanonicalPageLifetime(tx,t); // shared canonical resolver; Save itself still checks the pinned lifetime
      return {accountId:p.accountId,boardId:p.boardId,pageId:p.pageId};
    }},{enabled:true,authorityStoreId:nativeJazz.appId});
    ok(!!save,"witnessed native serializable Page Save");
    const leases=g=>observer.prepare("SELECT id,operation_identity FROM patchboard_mcp_write_lease WHERE grant_id=?").all(g);
    const stop=(who,ref)=>({grantId:ref,clientId:reg.client_id,expectedVersion:1,requestId:"fixture-http-disconnect-"+who});
    mountedFixture={authority:pageAuth,async save(g,command){
      const r=await save(g,command);
      if(revokeAfter&&r.kind==="committed")
        ok((await disconnectAfterMcpWritesDrain(DB,user.id,stop("after-commit",initial.ref),{maxWaitMs:0})).committedVersion===2,
        "true Disconnect committed after leased native Save and before HTTP output");
      return r;
    }};
    async function withClient(cred,run){
      const client=new Client({name:"isolated-native-page-save",version:"0.1.0"});
      const transport=new StreamableHTTPClientTransport(new URL(RESOURCE),{
        requestInit:{headers:{authorization:"Bearer "+cred.access_token}},
        fetch:(input,init)=>{
          const text=input instanceof Request?input.url:String(input);
          ok(text===RESOURCE,"stock MCP client stays on exact isolated loopback resource");
          return loopbackFetch(input,init);
        },
      });
      try{await client.connect(transport);return await run(client);}
      finally{await client.close();await transport.close();}
    }
    const call=(cred,args,name=PERSONAL_PAGE_SAVE_TOOL)=>withClient(cred,c=>c.callTool({name,arguments:args}));
    const decode=r=>JSON.parse(r.content.find(ch=>ch.type==="text").text);
    const command=(epoch,requestId,expectedVersion,hideOptionalDescription,meetingPlace)=>({
      membershipEpoch:epoch,requestId,expectedVersion,rules:{hideOptionalDescription,meetingPlace}
    });
    const rr=(accountId)=>db.one(rowsFor(accountId));
    const receipts=()=>db.all(jazzApp.pagePersonalReceipts.where({boardId:board}));
    const witnesses=()=>db.all(jazzApp.pagePersonalSaveAttempts.where({boardId:board}));
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

    if (process.env.DIM0_TEST_PAGE_COOKIE_BOOTSTRAP === "1") {
      step="one listener: verified fixture session /me and canonical bootstrap for both Viewers";
      const bootstrapUrl=new URL(PERSONAL_PAGE_BROWSER_BOOTSTRAP_PATH,routeOrigin);
      bootstrapUrl.searchParams.set("board_id",board);
      async function browserContext(signed,who) {
        const wire={cookie:signed.get("cookie"),origin:routeOrigin,"sec-fetch-site":"same-origin"};
        const me=await loopbackFetch(new URL("/patchboard-private/api/me",routeOrigin),{headers:wire});
        const found=await json(me);
        ok(me.ok&&found.accountId===who,"fresh fixture /me returns verified Jazz account");
        wire[PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER]=found.accountId;
        const got=await loopbackFetch(bootstrapUrl,{headers:wire});
        const ctx=await json(got);
        ok(got.ok&&got.headers.get("cache-control")==="no-store"&&ctx.accountId===who&&ctx.boardId===board&&
          ctx.canonicalPageId===selection.page&&ctx.layerId===null&&ctx.lifetimeId===lifetime&&ctx.membershipEpoch===epochs.get(who),
          "same-origin bootstrap returns native canonical Page and membership");
        const readUrl=new URL(PERSONAL_PAGE_BROWSER_READ_PATH,routeOrigin);
        readUrl.searchParams.set("board_id",ctx.boardId);
        readUrl.searchParams.set("page_id",ctx.canonicalPageId);
        return {ctx,async read(){
          const r=await loopbackFetch(readUrl,{headers:wire});
          const snap=await json(r);
          ok(r.ok&&r.headers.get("cache-control")==="no-store"&&snap.lifetimeId===ctx.lifetimeId&&
            snap.membershipEpoch===ctx.membershipEpoch,"Cookie snapshot bound to the returned bootstrap context");
          return snap;
        }};
      }
      const a=await browserContext(headers,account), b=await browserContext(nativeViewerB.headers,accountB);
      const oldA=await a.read(), oldB=await b.read();
      step="one listener: scoped native MCP Save then first-party Cookie readback";
      const result=decode(await call(credential,command(a.ctx.membershipEpoch,"bootstrap-seam-a",oldA.version,false,"normal")));
      const newA=await a.read(), newB=await b.read();
      ok(result.kind==="committed"&&result.receipt.version===oldA.version+1&&newA.version===result.receipt.version&&
        newA.rules.hideOptionalDescription===false&&newA.rules.meetingPlace==="normal"&&same(oldB,newB)&&
        await readBoardSource()===sharedBefore,"scoped A Save persists and reads back; B and shared source unchanged");
      console.log("1/1 native same-listener fixture /me -> bootstrap -> MCP Save -> Cookie readback; B and shared source unchanged");
      return;
    }

    step="native Page JWT no Board or refresh, missing bearer denied";
    const tools=await withClient(credential,async c=>(await c.listTools()).tools);
    ok(tools.length===1&&tools[0].name==="save_personal_page","actual tools/list exposes precisely one Page Save");
    const input=tools[0].inputSchema;
    ok(same(Object.keys(input.properties).sort(),["expectedVersion","membershipEpoch","requestId","rules"]) &&
      input.additionalProperties===false && input.properties.rules.additionalProperties===false &&
      same(Object.keys(input.properties.rules.properties).sort(),["hideOptionalDescription","meetingPlace"]),
      "strict SDK schema exposes no identity or shared Board fields");
    let boardToolDenied=false;
    try{boardToolDenied=(await call(credential,{},"write_note")).isError===true;}
    catch{boardToolDenied=true;}
    ok(boardToolDenied,"Board write tool not routed through Page grant");
    const noBearer=await loopbackFetch(RESOURCE,{method:"POST"});
    ok(noBearer.status===404,"missing bearer cannot initialize MCP Save");
    const refreshed=await runNative(new Request(discovery.token_endpoint,{method:"POST",
      headers:{accept:"application/json","content-type":"application/x-www-form-urlencoded"},
      body:new URLSearchParams({grant_type:"refresh_token",client_id:reg.client_id,refresh_token:"fixture-no-refresh",resource:RESOURCE})}));
    const refreshResult=await json(refreshed);
    ok(!refreshed.ok&&!refreshResult.access_token&&!refreshResult.refresh_token,"real detached OAuth provider refuses Page refresh");
    ok((await receipts()).length===0&&(await witnesses()).length===0,"negative controls did not write");

    step="actual HTTP initialized, native A Save and same request id";
    const c=command(epochA,"http-save-1",4,false,"normal");
    const firstSave=decode(await call(credential,c));
    ok(firstSave.kind==="committed"&&firstSave.receipt?.requestId===c.requestId&&
      firstSave.receipt.membershipEpoch===epochA&&firstSave.receipt.version===5&&firstSave.receipt.changed===true,
      "real HTTP SDK result contains confirmed native A receipt");
    ok(same(decode(await call(credential,c)),firstSave),"exact same request id returns original business receipt");
    ok((await receipts()).length===1&&(await witnesses()).length===2&&(await rr(account))?.version===5&&
      (await rr(accountB))?.version===9&&leases(initial.ref).length===0,"native A settings, business receipt and per-attempt row match");
    step="same native store lets Cookie A observe MCP Save; B and shared source unchanged";
    await expectedCookie(headers,account,5,false,"normal");
    await expectedCookie(nativeViewerB.headers,accountB,9,false,"normal");
    ok(await readBoardSource()===sharedBefore,"private Save leaves shared Board/Page source untouched");
    const stale=decode(await call(credential,command(epochA,"http-stale",4,true,"first")));
    const conflict=decode(await call(credential,command(epochA,"http-save-1",4,true,"first")));
    ok(stale.kind==="rejected"&&conflict.kind==="rejected"&&(await receipts()).length===1&&
      (await witnesses()).length===2&&leases(initial.ref).length===0&&(await rr(account))?.version===5,"stale and conflicting reuse do not mutate or strand");

    step="native Save committed before real Disconnect; blocked response becomes unknown";
    revokeAfter=true;
    const lostA=decode(await call(credential,command(epochA,"http-before-disconnect",5,true,"first")));
    revokeAfter=false;
    ok(lostA.kind==="unknown"&&!lostA.receipt&&(await rr(account))?.version===6&&
      (await receipts()).length===2,"known durable Save not exposed across withdrawn authority");
    const stillSigned=await verifyJwsAccessToken(credential.access_token,verifierOptions);
    const noGrant=await loopbackFetch(RESOURCE,{method:"POST",headers:{authorization:"Bearer "+credential.access_token}});
    ok(stillSigned.sub===user.id&&noGrant.status===404,"validly signed but revoked Page grant cannot access HTTP tools");
    step="OAuth Disconnect does not log the existing first-party Cookie out";
    await expectedCookie(headers,account,6,true,"first");
    await expectedCookie(nativeViewerB.headers,accountB,9,false,"normal");

    step="independent B native uncertain Save and exact retry keeps original unknown lease";
    loseAck=true;
    const cb=command(epochB,"http-b-unknown",9,true,"first");
    const lostB=decode(await call(credentialB,cb));
    loseAck=false;
    const priorB=leases(initialB.ref);
    ok(lostB.kind==="unknown"&&!lostB.receipt&&priorB.length===1&&(await rr(accountB))?.version===10,"unknown not falsely called rollback");
    const retryB=decode(await call(credentialB,cb));
    ok(retryB.kind==="committed"&&retryB.receipt.version===10&&same(leases(initialB.ref),priorB)&&
      (await receipts()).length===3&&(await rr(account))?.version===6,"B exact retry confirms business receipt without clearing the original lease");
    try{await disconnectAfterMcpWritesDrain(DB,nativeViewerB.user.id,stop("pending-b",initialB.ref),{maxWaitMs:0});
      ok(false,"unknown exact attempt must keep Disconnect pending");}
    catch(e){ok(e.name==="GrantDrainPending","real Disconnect must remain pending when original write is unknown");}

    step="Cookie Read does not settle B's unknown OAuth Save lease";
    await expectedCookie(nativeViewerB.headers,accountB,10,true,"first");
    await expectedCookie(headers,account,6,true,"first");
    ok(same(leases(initialB.ref),priorB)&&await readBoardSource()===sharedBefore,
      "Cookie read cannot settle MCP lease or change shared Board/Page source");
    console.log("4/4 combined same-origin Cookie GET + native MCP Save stage groups passed, one loopback and one store");
    console.log("MCP_SCHEMA "+JSON.stringify(input));
    console.log("5/5 native isolated loopback MCP Save stage groups passed");
    console.log("Real signed Page JWT, verified issuer/JWKS and existing Page origin, actual MCP 1.29.0 stock HTTP and native Jazz SQLite; synthetic accounts and detached consent bridge only");
    console.log("Tool: "+PERSONAL_PAGE_SAVE_TOOL+" | POST "+PERSONAL_PAGE_SAVE_PILOT_PATH+" | keys membershipEpoch, expectedVersion, requestId, rules.hideOptionalDescription, rules.meetingPlace");
  } finally {
    await pilot?.close();
    await nativeJazz?.close();
    observer?.close();
    DB?.close();
    rmSync(root,{recursive:true,force:true});
    hooks.deregister();
  }
}
function safeError(x) { return /^[a-z_]{1,48}$/.test(x??"") ? x : "redacted"; }
await main().catch((e)=>{console.error("FAIL: "+step+" ["+(e?.name??"Error")+"]");process.exitCode=1;});
