import assert from "node:assert/strict";
import {createServer} from "node:net";
import {createReadStream} from "node:fs";
import {stat,mkdtemp,rm,realpath} from "node:fs/promises";
import {join,resolve,extname,sep} from "node:path";
import {tmpdir} from "node:os";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {configuredLocalMcpActivity} from "../../src/external-mcp-activity.ts";

const freePort=()=>new Promise((yes,no)=>{
  const s=createServer().once("error",no).listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>yes(p))});
});
const mime={".html":"text/html; charset=utf-8",".js":"application/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".woff2":"font/woff2",".svg":"image/svg+xml",".png":"image/png",".ico":"image/x-icon",".wasm":"application/wasm",".json":"application/json"};
function staticSpa(req,res,dist,pathname){
  if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405,{"cache-control":"no-store"}).end();return true}
  // Only serve the disposable built frontend. Never map arbitrary filesystem
  // paths, other origins, issuer routes, credentials or runtime configuration.
  const rel=pathname==="/"||pathname==="/boards"||/^\/boards\/[0-9a-f-]{36}\/?$/.test(pathname)?"index.html":pathname.replace(/^\//,"");
  const file=resolve(dist,rel);
  if(!file.startsWith(dist+sep)){res.writeHead(404).end();return true}
  void (async()=>{
    try{
      const p=await realpath(file);
      if(!p.startsWith(dist+sep)||!(await stat(p)).isFile()){res.writeHead(404).end();return}
      res.writeHead(200,{"content-type":mime[extname(p)]??"application/octet-stream","cache-control":"no-store"});
      if(req.method==="HEAD")res.end();else createReadStream(p).on("error",()=>res.destroy()).pipe(res);
    }catch{if(!res.headersSent)res.writeHead(404);res.end()}
  })();
  return true;
}

/** All callers use the one original in-memory fixture grant. The browser
 * session is a disposable Better Auth user/session, not an OAuth tool grant. */
export async function createLocalActivityServer({sql,grant,dist}){
  assert.equal(process.env.DIM0_WAVE82_ACTIVITY_UI,"1");
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM patchboard_oauth_grant").get().n,1);
  assert.ok(dist&&dist.startsWith("/"));
  dist=await realpath(dist);
  assert.ok((await stat(join(dist,"index.html"))).isFile());
  const root=await mkdtemp(join(tmpdir(),"dim0-wave82-activity-")),port=await freePort(),origin="http://127.0.0.1:"+port;
  Object.assign(process.env,{PATCHBOARD_PRIVATE_ROOT:join(root,"auth-fixture"),PATCHBOARD_PRIVATE_ORIGIN:origin,
    PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_PORT:String(port),PATCHBOARD_PRIVATE_DIM0_ONLY:"1",PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED:"1"});
  const {auth}=await import("../../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../../src/private-auth/db.ts");
  const {deletionFenced}=await import("../../src/account-adapters/account-deletion-fence.ts");
  const {startBoardServer}=await import("../../src/http-server.ts");
  const {handlePrivateCanvasStream}=await import("../../src/private-canvas-stream.ts");
  const {handlePrivateAuth}=await import("../../src/private-auth/http.ts");
  const {privateBoardRequest}=await import("../../src/private-board-routes.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  let instance,shutdown,tracker,closed=false,actor;
  const resolveAccount=subject=>instance.jazz.createAccountFor(subject);
  const grantCount=()=>sql.prepare("SELECT COUNT(*) AS n FROM patchboard_oauth_grant").get().n;
  const browserGrantCount=()=>privateAuthDatabase().prepare("SELECT COUNT(*) AS n FROM patchboard_oauth_grant").get().n;
  async function start(){
    assert.equal(instance,undefined);
    tracker=configuredLocalMcpActivity(origin,"1");assert.ok(tracker);
    shutdown=new AbortController();
    instance=await startBoardServer({port,staticDir:dist,publicPath:"/patchboard-private",publicOrigin:origin,dataPath:join(root,"jazz"),privatePermissions:permissions,
      authenticate:async request=>{
        const session=await auth.api.getSession({headers:request.headers});
        if(!session||deletionFenced(privateAuthDatabase(),session.user.id))return null;
        return {userId:session.user.id,expiresAt:Math.floor(session.session.expiresAt.getTime()/1000)};
      },extraHandler:(req,res,db)=>{
        if(req.headers.host!==new URL(origin).host||shutdown.signal.aborted){res.writeHead(503,{"cache-control":"no-store"}).end();return true}
        const pathname=new URL(req.url??"/",origin).pathname;
        // Never expose or use the issuer or an external MCP grant here.
        if(pathname.startsWith("/patchboard-auth/")||pathname.startsWith("/.well-known/")||pathname.startsWith("/patchboard-private-mcp")||pathname==="/patchboard-private/oauth-consent"){
          res.writeHead(404,{"cache-control":"no-store"}).end();return true;
        }
        if(handlePrivateCanvasStream(req,res,db,resolveAccount,shutdown.signal))return true;
        if(pathname.startsWith("/patchboard-private/api/"))
          return handlePrivateAuth(req,res,db,resolveAccount,received=>privateBoardRequest(received,db,resolveAccount,tracker));
        if(pathname.startsWith("/patchboard-private/jazz")||pathname==="/health")return false;
        return staticSpa(req,res,dist,pathname);
      }});
    assert.equal(instance.port,port);
  }
  async function stop(){
    if(!instance)return;
    const old=instance;
    shutdown.abort();await old.close();instance=undefined;
  }
  try{
    await start();
    const subject=grant.userId;
    await ctx.internalAdapter.createUser({id:subject,name:"Wave82 Disposable",email:undefined,emailVerified:false},{method:"passkey"});
    const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
    const cookieValue=session.token+"."+await makeSignature(session.token,ctx.secret);
    const name=ctx.authCookies.sessionToken.name;
    assert.equal((await auth.api.getSession({headers:new Headers({cookie:name+"="+cookieValue})})).user.id,subject);
    actor=await resolveAccount(subject);
    await instance.jazz.db.insert(app.boards,{title:"Wave82 continuous observation",ownerId:actor},{id:grant.boardId}).wait({tier:"global"});
    assert.equal(grantCount(),1);assert.equal(browserGrantCount(),0);
    return {origin,root,board:grant.boardId,actor,subject,cookie:{name,value:cookieValue,url:origin,httpOnly:true,sameSite:"Lax"},
      get db(){return instance.jazz.db},get tracker(){return tracker},
      async restart(){await stop();await start();assert.equal(await resolveAccount(subject),actor);assert.equal(grantCount(),1);assert.equal(browserGrantCount(),0)},
      async stop(){await stop()},
      async reopen(){await start();assert.equal(await resolveAccount(subject),actor);assert.equal(grantCount(),1);assert.equal(browserGrantCount(),0)},
      async close(){if(closed)return;closed=true;await stop();assert.equal(grantCount(),1);assert.equal(browserGrantCount(),0);closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}};
  }catch(error){await stop();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true});throw error}
}
