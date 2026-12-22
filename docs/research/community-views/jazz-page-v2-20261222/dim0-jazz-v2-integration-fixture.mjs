#!/usr/bin/env node
/**
 * DIM0 personal Page: Jazz v2 migration guard + OAuth integration fixture.
 * Base 8105f4fe0f640b93dfc1215a1a386b18d133e877.
 * Companion to dim0-page-jazz-source-v2.patch;
 * apply v2 directly to the base, not on v1 or on the lost 085dcb19 candidate.
 *
 * Local Node only: node --check dim0-jazz-v2-integration-fixture.mjs
 *                  node dim0-jazz-v2-integration-fixture.mjs --self-test
 * The self-test tests assertions with in-memory examples, NO Jazz or OAuth.
 *
 * Generation / runtime (not executed here):
 *  1. Use two disposable checkouts of this base with an ALREADY linked exact
 *     jazz-tools@2.0.0-beta.5 closure and matching platform binding. Keep baseline
 *     unchanged. Apply only v2 in the second: git apply --check --whitespace=error
 *     <absolute-v2-patch>; then git apply <absolute-v2-patch>. No install/link/pin
 *     substitution, no working deployment, no CI. Mere content-cache is not enough.
 *  2. In the modified checkout's integrations/patchboard:
 *     pnpm --filter @patchboard/jazz-schema run generate
 *     pnpm --filter @patchboard/jazz-schema run generate:private
 *     pnpm --filter @patchboard/jazz-schema run generate:private:check
 *     pnpm --filter @patchboard/server run typecheck
 *     Review jazz.generated.ts for exactly both new typed tables. If the pinned
 *     generator does not produce the schema/migration files expected below, stop;
 *     do not manufacture generated files or use Better Auth's migration command.
 *  3. Run this companion with --schema <baseline-jazz-schema> <patched-jazz-schema>.
 *     That checks jazz.app.json, both permissions JSON, old/new snapshots, and
 *     migration filenames/history. Review new migration source as add-only, with
 *     no backfill/deletes or writes to other tables. Keep old tracked migrations
 *     and snapshots byte-identical.
 *  4. In one synthetic storage fixture modeled on canvas-migration-ancestry.test.mjs,
 *     boot the old generated `app` with old policy and JAZZ_APP_DIR, seed one board,
 *     Organizer plus Viewer A/B and one canvas record (save IDs, row, roleVersion).
 *     Close; point JAZZ_APP_DIR at generated v2 and reopen the same temporary store
 *     twice. Assert exact saved rows/versions after both opens, zero preferences and
 *     receipts before a Page command, and matching receipts/rules after a v2
 *     command and a subsequent restart. Also test a fresh v2 temporary store.
 *     The server native example covers storage/replay and relies on synthetic
 *     admission and Page lookup, not HTTP/OAuth:
 *     pnpm --filter @patchboard/server exec tsx --test test/page-private-jazz.native.example.mjs
 *  5. For actual OAuth, call exported runOAuthPageFixture from a new, isolated
 *     loopback acceptance harness with the real ports described below. An existing
 *     linked test runner/browser and host-side Page integration are prerequisites;
 *     this file neither mounts them nor proves their existence.
 *
 * Use only synthetic accounts. Organizer owns Board and publishes its Page/Applet;
 * two separate signed-in Viewer profiles are members. Owner uses existing
 * Board authorization (no Page write by Owner is assumed by v2). Set up a second
 * ordinary board to make the single consented Board ID observable.
 */
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";

export const BASE = "8105f4fe0f640b93dfc1215a1a386b18d133e877";
export const PARENT_SCHEMA = "8a2d030366c3";
const PARENT_FILE = "20261215T141046-" + PARENT_SCHEMA + ".json";
const added = ["pagePersonalReceipts", "pagePersonalSettings"];
const deny = {read:"false", insert:"false", update:"false", delete:"false"};
const common = {accountId:"uuid", boardId:"uuid", pageId:"string", membershipEpoch:"uuid"};
const expected = {
  pagePersonalSettings: {
    columns:{...common, version:"int", hideOptionalDescription:"boolean", meetingPlace:{enum:["normal","first"]}},
    indexes:["accountId","boardId","pageId"],
  },
  pagePersonalReceipts: {
    columns:{...common, requestId:"string", version:"int", changed:"boolean", fingerprint:"string"},
    indexes:["accountId","boardId","pageId","requestId"],
  },
};
const keys = obj => Object.keys(obj).sort();
const priorEntries = (before, after) => {
  for (const [k,v] of Object.entries(before)) assert.deepEqual(after[k],v,"changed prior entry: "+k);
};
const onlyAdds = (before, after) => {
  assert.deepEqual(keys(after).filter(k=>!Object.hasOwn(before,k)),added);
  priorEntries(before,after);
};

export function assertSchemaDelta(base,next) {
  onlyAdds(base.app.tables,next.app.tables);
  for(const name of added) assert.deepEqual(next.app.tables[name],expected[name]);
  priorEntries(base.app.history,next.app.history);
  assert.deepEqual(keys(next.app.history).filter(k=>!Object.hasOwn(base.app.history,k)),[PARENT_SCHEMA]);
  assert.deepEqual(next.app.history[PARENT_SCHEMA]?.tables,base.app.tables);
  assert.deepEqual(next.app.migrations.slice(0,-1),base.app.migrations);
  const last=next.app.migrations.at(-1);
  assert.deepEqual(keys(last),["createTables","from"]);
  assert.equal(last.from,PARENT_SCHEMA);
  assert.deepEqual([...last.createTables].sort(),added);
  for(const mode of ["guest","private"]) {
    onlyAdds(base[mode].tables,next[mode].tables);
    for(const name of added) assert.deepEqual(next[mode].tables[name],deny,mode+" "+name);
  }
  if(base.snapshot || next.snapshot) {
    onlyAdds(base.snapshot,next.snapshot);
    for(const name of added) {
      const table=next.snapshot[name];
      assert.deepEqual(table.columns.map(c=>c.name).sort(),keys(expected[name].columns));
      assert.deepEqual(table.indexed_columns,expected[name].indexes);
      assert.ok(table.columns.every(c=>c.nullable===false),name+" requires non-null columns");
    }
  }
}

function generated(dir, snapshot) {
  const json = p => JSON.parse(readFileSync(join(dir,p),"utf8"));
  return {
    app:json("jazz.app.json"), guest:json("jazz.permissions.json"),
    private:json("private.permissions.json"),
    snapshot:json(join("migrations","snapshots",snapshot)),
  };
}

export function checkGeneratedDirs(base,next) {
  const snapshots = dir => readdirSync(join(dir,"migrations","snapshots")).filter(n=>n.endsWith(".json"));
  const migrations = dir => readdirSync(join(dir,"migrations")).filter(n=>n.endsWith(".ts"));
  const unchangedFiles = (path, oldNames, newNames) => {
    for(const n of oldNames) {
      assert.ok(newNames.includes(n),"missing old generated file: "+n);
      assert.deepEqual(readFileSync(join(base,path,n)),readFileSync(join(next,path,n)),"rewritten history: "+n);
    }
    const names=newNames.filter(n=>!oldNames.includes(n));
    assert.equal(names.length,1,"expect one additive step in "+path);
    return names[0];
  };
  assert.ok(snapshots(base).includes(PARENT_FILE),"verify exact baseline snapshot first");
  const s = unchangedFiles("migrations/snapshots",snapshots(base),snapshots(next));
  const m = unchangedFiles("migrations",migrations(base),migrations(next));
  const match=s.match(/^\d{8}T\d{6}-([0-9a-f]{12})\.json$/);
  assert.ok(match,"unexpected new schema snapshot name");
  assert.ok(m.endsWith("-"+PARENT_SCHEMA+"-"+match[1]+".ts"),"verify migration parent and new hash");
  assertSchemaDelta(generated(base,PARENT_FILE),generated(next,s));
  return {parent:PARENT_SCHEMA,next:match[1],snapshot:s,migration:m};
}

/**
 * Positive synthetic OAuth fixture; host scenario ports REQUIRED, no fallback:
 *
 *  ports.seed(): {boardId,pageId,organizerPage,viewerA,viewerB}. Page identity
 *    comes from the fixture's real canonical Page resolver and each verified
 *    account, never the personalization body. B uses ordinary native admission.
 *  ports.grant({signedInAs,boardId,scopes}): {accessToken,refreshToken?,clientId,grantId}.
 *    Reuse oauthGrant (apps/web/test/private-oauth-mcp-proof.mjs:109–193):
 *    resource discovery, DCR, PKCE S256, state, real consent UI and token exchange.
 *    Assert the consent UI includes page:personalize explicitly when requested
 *    (not just the first scope). Resolve grantId from the approving account's
 *    ordinary connected-apps list filtered by the synthetic clientId.
 *  ports.effectiveGrant(token): {boardId,grantId,scopes}; verify via real
 *    authorized list_boards plus verified local token scope metadata/admission,
 *    ignoring internal audiences/issuer output; never log tokens.
 *  ports.refresh(grant,{scopes}): refreshed grant from ordinary token exchange
 *    (same client/resource), pin scopes explicitly if provider accepts scope;
 *    independently assert returned effective Board, grant reference, scopes.
 *  ports.readPage(principal), ports.savePage(principal, command): real scoped
 *    Page handlers. Return server snapshot and receipt respectively. The loopback
 *    browser route plus MCP operation names must be taken from actual integration,
 *    not guessed here. ports.watchPage(principal) yields a private observer with
 *    ready(), mark(), exactlyOneEmptyAfter(mark), unchangedSince(mark), closed(),
 *    close(). Drain initial notifications before ready(); close promises and
 *    positive waiting must be bounded by fixture timeouts (no sleeping to guess).
 *    Native Viewer B observes its own view via an independent browser session.
 *  ports.inspectSynthetic() returns {settingsRows,receiptRows,canonical,applet}.
 *    Check transient UI snapshots in addition if present; never query real data.
 *  ports.disconnect(grant,{signedInAs}): ordinary Connected apps > Disconnect >
 *    confirm, then verify durable revoked status in the signed-in grant owner's
 *    UI. This is Viewer A, not necessarily the Board's owner. No SQL writes.
 *  ports.expectDisconnected(principal): a normal Page call is not admitted
 *    (fixture's expected 401/no private body); assert both access tokens. The
 *    Page transport's documented disconnect status may instead be a transport
 *    auth denial, never a successful Page response.
 *  effectiveGrant() must use verified claims, not echo the requested scopes.
 */
export async function runOAuthPageFixture(ports) {
  const {boardId, organizerPage, viewerA, viewerB} = await ports.seed();
  const sort = scopes => [...scopes].sort();
  const pageScopes = ["board:read","page:personalize"];
  const ownerGrant = await ports.grant({signedInAs:organizerPage,boardId,scopes:["board:read","board:write"]});
  const ownerEffective=await ports.effectiveGrant(ownerGrant.accessToken);
  assert.deepEqual({...ownerEffective,scopes:sort(ownerEffective.scopes)},
    {boardId,grantId:ownerGrant.grantId,scopes:["board:read","board:write"]});
  const a = await ports.grant({signedInAs:viewerA,boardId,scopes:[...pageScopes,"offline_access"]});
  assert.ok(a.refreshToken,"offline_access must issue a refresh token");
  const checkA = async token => {
    const actual=await ports.effectiveGrant(token);
    assert.equal(actual.boardId,boardId);
    assert.equal(actual.grantId,a.grantId);
    // offline_access is authorization-server refresh entitlement; it need not
    // be represented in the resource's effective tool rights.
    assert.deepEqual(sort(actual.scopes.filter(s=>s!=="offline_access")),pageScopes);
  };
  await checkA(a.accessToken);
  let watcherA,watcherB,rotatedWatch;
  try {
    watcherA=await ports.watchPage(viewerA); watcherB=await ports.watchPage(viewerB);
    await Promise.all([watcherA.ready(),watcherB.ready()]);
    const b0=await ports.readPage(viewerB), a0=await ports.readPage(a.accessToken);
    assert.equal(a0.version,0); assert.equal(b0.version,0);
    const start=await ports.inspectSynthetic();
    assert.equal(start.settingsRows,0); assert.equal(start.receiptRows,0);
    const bMark=watcherB.mark();
    const first={requestId:"page-first",membershipEpoch:a0.membershipEpoch,expectedVersion:0,
      rules:{hideOptionalDescription:true,meetingPlace:"first"}};
    const aFirst=watcherA.mark();
    const r1=await ports.savePage(a.accessToken,first);
    assert.deepEqual(r1,{requestId:first.requestId,membershipEpoch:a0.membershipEpoch,version:1,changed:true});
    await watcherA.exactlyOneEmptyAfter(aFirst);
    // A receipt confirms the command; addressed signal and fresh read are
    // separate assertions. The receipt contains no browser acknowledgement.
    assert.deepEqual(await ports.readPage(a.accessToken),{
      membershipEpoch:a0.membershipEpoch,version:1,rules:first.rules,
    });
    const rotated=await ports.refresh(a,{scopes:[...pageScopes,"offline_access"]});
    assert.ok(rotated.accessToken);
    assert.equal(rotated.clientId,a.clientId);
    await checkA(rotated.accessToken);
    rotatedWatch=await ports.watchPage(rotated.accessToken);
    await rotatedWatch.ready();
    const second={...first,requestId:"page-second",expectedVersion:1,
      rules:{...first.rules,meetingPlace:"normal"}};
    const aSecond=watcherA.mark();
    const r2=await ports.savePage(rotated.accessToken,second);
    assert.deepEqual(r2,{requestId:second.requestId,membershipEpoch:a0.membershipEpoch,version:2,changed:true});
    await watcherA.exactlyOneEmptyAfter(aSecond);
    const replayMark=watcherA.mark();
    assert.deepEqual(await ports.savePage(rotated.accessToken,first),r1);
    await watcherA.unchangedSince(replayMark);
    assert.deepEqual(await ports.readPage(rotated.accessToken),{
      membershipEpoch:a0.membershipEpoch,version:2,rules:second.rules,
    });
    await watcherB.unchangedSince(bMark);
    assert.deepEqual(await ports.readPage(viewerB),b0);
    assert.deepEqual(await ports.inspectSynthetic(),{...start,settingsRows:1,receiptRows:2});
    await ports.disconnect(a,{signedInAs:viewerA});
    await rotatedWatch.closed();
    await Promise.all([ports.expectDisconnected(a.accessToken),ports.expectDisconnected(rotated.accessToken)]);
    assert.deepEqual(await ports.readPage(viewerB),b0);
    assert.deepEqual(await ports.readPage(viewerA),{
      membershipEpoch:a0.membershipEpoch,version:2,rules:second.rules,
    });
  } finally { await Promise.all([rotatedWatch,watcherA,watcherB].filter(Boolean).map(w=>w.close())); }
}

function selfTest() {
  const base={app:{tables:{boards:{columns:{title:"string"}}},history:{old:{tables:{}}},
    migrations:[{from:"old",createTables:["boards"]}]},guest:{tables:{boards:{read:"true"}}},
    private:{tables:{boards:{read:"false"}}}};
  const next=structuredClone(base);
  Object.assign(next.app.tables,expected);
  next.app.history[PARENT_SCHEMA]={tables:structuredClone(base.app.tables)};
  next.app.migrations.push({from:PARENT_SCHEMA,createTables:[...added]});
  for(const kind of ["private","guest"])for(const name of added) next[kind].tables[name]={...deny};
  assertSchemaDelta(base,next);
  const permissive=structuredClone(next);
  permissive.private.tables.pagePersonalReceipts.read="true";
  assert.throws(()=>assertSchemaDelta(base,permissive),{code:"ERR_ASSERTION"});
  const changed=structuredClone(next);
  changed.app.tables.boards.columns.title="uuid";
  assert.throws(()=>assertSchemaDelta(base,changed),{code:"ERR_ASSERTION"});
  const wrongParent=structuredClone(next); wrongParent.app.migrations.at(-1).from="other";
  assert.throws(()=>assertSchemaDelta(base,wrongParent),{code:"ERR_ASSERTION"});
  console.log("4/4 in-memory schema assertion cases: additive, policy, old column, parent");
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  if(process.argv.length===3&&process.argv[2]==="--self-test") selfTest();
  else if(process.argv.length===5&&process.argv[2]==="--schema") {
    console.log(JSON.stringify(checkGeneratedDirs(process.argv[3],process.argv[4])));
  } else {
    console.error("Usage: node "+process.argv[1]+" --self-test | --schema <base-jazz-schema> <next-jazz-schema>");
    process.exitCode=2;
  }
}
