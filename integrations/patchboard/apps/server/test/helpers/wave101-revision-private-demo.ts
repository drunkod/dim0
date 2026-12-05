import { join, resolve } from "node:path";
import { setMaxListeners } from "node:events";
import { writeFileSync,readFileSync,existsSync } from "node:fs";
import {app} from "@patchboard/jazz-schema";
import {noteRestoreOperationIdentity} from "../../src/canvas-note-revisions.ts";
import type { Db } from "jazz-tools";
import { fileURLToPath } from "node:url";
import { startBoardServer } from "../../src/http-server.ts";
import { auth } from "../../src/private-auth/auth.ts";
import { privateBoardRequest } from "../../src/private-board-routes.ts";
import { handlePrivateCanvasStream } from "../../src/private-canvas-stream.ts";
import {qaHttpsCatalogProfile} from "../../src/qa-https-catalog-profile.ts";
import { privateAuthConfig } from "../../src/private-auth/config.ts";
import { closePrivateAuthDatabase,privateAuthDatabase } from "../../src/private-auth/db.ts";
import {deletionFenced} from "../../src/account-adapters/account-deletion-fence.ts";
import { handlePrivateAuth } from "../../src/private-auth/http.ts";
import {configuredLocalMcpActivity} from "../../src/external-mcp-activity.ts";
import { handlePrivateMcp } from "../../src/private-mcp.ts";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };

const httpsCatalog = qaHttpsCatalogProfile();
const config = privateAuthConfig();
const activity=configuredLocalMcpActivity(config.origin,process.env.PATCHBOARD_MCP_OBSERVE);
if(process.env.DIM0_WAVE101_REVISION_FIXTURE!=="1"||
  new URL(config.origin).hostname!=="dim0-persistent.localhost"||
  !config.root.split("/").at(-1)?.startsWith(".dim0-persistent-catalog-rehearsal-"))
  throw new Error("Wave101 test-only loopback fixture required");
const gates=join(config.root,"wave101-restore-evidence");
type Gate={boardId:string;actorId:string;entityId:string;expectedVersion:number;requestId:string};
const uuid=/^[a-f0-9-]{36}$/;
/** Only capture the synthetic gated board and result. Read the actual Jazz
 * inventory after a persisted native commit, or an exact MCP replay. No
 * network inspection endpoint, no changes to any transaction/admission. */
function capturedRestoreDb(db:Db,adapter:"native"|"mcp"):Db{
  return new Proxy(db,{get(target,key){
    if(key==="serializableTransaction")return async(...args:Parameters<Db["serializableTransaction"]>)=>{
      const result=await target.serializableTransaction(...args);
      const value=result.value as {entity?:{id?:unknown;boardId?:unknown;version?:unknown;updatedBy?:unknown;kind?:unknown};replayed?:unknown}|null;
      const entity=value?.entity;
      if(!entity||entity.kind!=="node"||typeof entity.id!=="string"||!uuid.test(entity.id)||typeof value?.replayed!=="boolean")return result;
      const path=join(gates,entity.id+".gate.json");
      if(!existsSync(path))return result;
      const gate=JSON.parse(readFileSync(path,"utf8")) as Gate;
      if(!uuid.test(gate.entityId)||!uuid.test(gate.boardId)||!uuid.test(gate.actorId)||
        !/^[A-Za-z0-9_-]{1,128}$/.test(gate.requestId)||gate.expectedVersion!==2||
        entity.id!==gate.entityId||entity.boardId!==gate.boardId||entity.version!==3||entity.updatedBy!==gate.actorId)return result;
      const capture=async()=>{
        const snapshot=await target.serializableTransaction(async tx=>Promise.all([
          app.canvasEntities,app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasNoteRestoreReceipts
        ].map(async table=>(await tx.all(table.where({boardId:gate.boardId}))).sort((a,b)=>a.id.localeCompare(b.id)))));
        const identity=noteRestoreOperationIdentity({boardId:gate.boardId,actorId:gate.actorId,id:gate.entityId,expectedVersion:gate.expectedVersion,requestId:gate.requestId});
        const receipt=await target.one(app.canvasNoteRestoreReceipts.where({id:identity.receiptId}));
        if(!receipt||receipt.fingerprint!==identity.fingerprint||receipt.committedVersion!==3||receipt.requestId!==gate.requestId)
          throw Error("Wave101 gated restore receipt mismatch");
        writeFileSync(join(gates,gate.entityId+"."+adapter+".json"),JSON.stringify({gate,result:value,inventory:snapshot.value}),{flag:"wx",mode:0o600});
      };
      if(value.replayed===true&&adapter==="mcp"){await capture();return result}
      if(value.replayed!==false||adapter!=="native")return result;
      return new Proxy(result,{get(tx,prop){
        if(prop==="wait")return async(options:Parameters<typeof tx.wait>[0])=>{await tx.wait(options);await capture();};
        const member=Reflect.get(tx,prop,tx);return typeof member==="function"?member.bind(tx):member;
      }});
    };
    const member=Reflect.get(target,key,target);return typeof member==="function"?member.bind(target):member;
  }});
}
const staticDir = resolve(fileURLToPath(new URL("../../../web/dist", import.meta.url)));
const jazzDataPath = join(config.root, "jazz");
if (jazzDataPath === config.databasePath || jazzDataPath.includes("/patchboard-nov21/")) {
  throw new Error("Private Jazz and Better Auth stores must be separate from the guest demo");
}
// Own the lifetime of application read streams; Jazz drains its own sockets.
const readStreams = new AbortController();
setMaxListeners(0, readStreams.signal);
const server = await startBoardServer({
  port: config.port,
  staticDir,
  publicPath: "/patchboard-private",
  publicOrigin: config.origin,
  dataPath: jazzDataPath,
  privatePermissions,
  authenticate: async (request) => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session||deletionFenced(privateAuthDatabase(),session.user.id)) return null; // CRITICAL: no acceptDeviceAccounts
    return {
      userId: session.user.id,
      expiresAt: Math.floor(session.session.expiresAt.getTime() / 1000),
    };
  },
  extraHandler: (request, response, db) => {
    if (readStreams.signal.aborted) {
      response.writeHead(503, { "cache-control": "no-store", Connection: "close" }).end();
      return true;
    }
    if(httpsCatalog){
      // Reject a wrong Host, including the health and legacy entry routes.
      if(request.headers.host!==new URL(httpsCatalog.origin).host){
        response.writeHead(421,{"cache-control":"no-store"});response.end();return true;
      }
      // Expired or altered seal closes the profile instead of falling back.
      try {
        const live=qaHttpsCatalogProfile();
        if(!live||live.origin!==httpsCatalog.origin||live.boardId!==httpsCatalog.boardId||
          live.root!==httpsCatalog.root||live.createdAtMs!==httpsCatalog.createdAtMs)
          throw new Error("QA profile changed");
      } catch {
        response.writeHead(503,{"cache-control":"no-store"});response.end();return true;
      }
    }
    return handlePrivateCanvasStream(request, response, db, (subject) => server.jazz.createAccountFor(subject), readStreams.signal) ||
    handlePrivateAuth(request, response, db, (subject) => server.jazz.createAccountFor(subject),
      (received) => privateBoardRequest(received, capturedRestoreDb(db,"native"),
        (subject) => server.jazz.createAccountFor(subject),activity),
    ) || handlePrivateMcp(request, response, capturedRestoreDb(db,"mcp"), (subject) => server.jazz.createAccountFor(subject), readStreams.signal,activity);
  },
});
// Test-only process identification, never enabled for public HTTPS.
const testPidPath = process.env.PATCHBOARD_PRIVATE_TEST_PID_FILE;
if (testPidPath) {
  if (process.env.PATCHBOARD_PRIVATE_DEV !== "1" ||
      testPidPath !== join(config.root, "qa-private-server.pid")) {
    throw new Error("Test PID file must be inside an explicit private loopback fixture");
  }
  writeFileSync(testPidPath, String(process.pid), { mode: 0o600 });
}
console.log("PRIVATE_AUTH_READY", JSON.stringify({
  origin: config.origin,
  port: server.port,
  authDb: config.databasePath,
  jazzStore: jazzDataPath,
  public: false,
}));
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  // Passive reads must not hold server.close() open indefinitely. Never
  // abort an admitted MCP POST (which can own a durable write lease).
  readStreams.abort();
  void (async () => {
    await server.close();
    closePrivateAuthDatabase();
  })().then(() => {
    process.stdout.write("PRIVATE_AUTH_STOPPED\n", () => process.exit(0));
  }, (error: unknown) => {
    console.error("PRIVATE_AUTH_STOP_FAILED", error instanceof Error ? error.name : "Unknown");
    process.exit(1);
  });
}
// Jazz beta.5 drains on these signals and re-raises the signal if no other
// listener remains. Keep our listeners until both HTTP and auth are closed;
// once() would disappear while the asynchronous shutdown is still running.
// Repeated signals must not exit early or start a second close.
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
