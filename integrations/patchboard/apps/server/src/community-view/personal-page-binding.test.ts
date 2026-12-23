import test from "node:test";
import assert from "node:assert/strict";
import {
  discoverCurrentCanonicalPageLifetime as discover, readVerifiedPersonalPageBinding as read,
  PageLifetimeUnavailable,
} from "./personal-page-binding.ts";
import { PageCanonicalUnavailable } from "./canonical-page.ts";

const uuid = (c: string) => [8,4,4,4,12].map(n => c.repeat(n)).join("-");
const accountId = uuid("a"), boardId = uuid("b"), givenId = "1".repeat(32);
const configEntityId = uuid("1"), lifetimeId = uuid("e"), earlier = uuid("f");
const cardId = "2".repeat(32), folderId = "3".repeat(32);
const binding = { accountId, boardId, pageId: givenId, layerId: null, expectedLifetimeId: lifetimeId };
const active = { id: uuid("7"), boardId, configEntityId, lifetimeId, active: true };
const retired = { ...active, id: uuid("6"), lifetimeId: earlier, active: false };

function note(id: string, type: string, parentId: string | null, label: string, markdown = "") {
  const storageId = [id.slice(0,8),id.slice(8,12),id.slice(12,16),id.slice(16,20),id.slice(20)].join("-");
  return {
    id: storageId, boardId, version: 1, updatedBy: accountId, deleted: false, kind: "node",
    payload: { id, graphUid: boardId, type:"note", parentId, style: {type}, label: {markdown:label}, content: {markdown} },
  };
}

function fixture(rows: typeof active[], options: {layerId?: string|null; error?: Error; member?: boolean} = {}) {
  const layerId = options.layerId ?? null;
  const calls: unknown[] = [];
  const stamp = { secret: true };
  const page = note(givenId,"text",layerId,"DIM0 Community Page",JSON.stringify({
    blocks:[{blockId:"one",entityId:cardId,fields:["title"]}],
  }));
  function before(receiver: unknown, query: { toJSON(): unknown }) {
    assert.equal(receiver, stamp);
    // Jazz beta.5 takes typed query builders; assert the actual serialized
    // filter columns without reflecting on private builder fields.
    const wire = JSON.parse(JSON.stringify(query)) as {
      conditions: readonly { column: string; op: string; value: unknown }[];
    };
    assert.ok(Array.isArray(wire.conditions));
    assert.ok(wire.conditions.every(item=>item.op==="eq"));
    const args=Object.fromEntries(wire.conditions.map(item=>[item.column,item.value]));
    calls.push(args);
    return args;
  }
  const tx = Object.assign(stamp, {
    async one(query: { toJSON(): unknown }) {
      const args=before(this,query);
      if(args.id===boardId) return { id:boardId, ownerId:uuid("c"), visibility:"private" };
      assert.equal(args.id,uuid("3"));
      return note(folderId,"folder",null,"Folder");
    },
    async all(query: { toJSON(): unknown }) {
      const args=before(this,query);
      if(args.userId===accountId) return options.member===false?[]:[{boardId,userId:accountId,role:"viewer"}];
      if(args.kind==="node") return [page,note(cardId,"text",layerId,"Card")];
      assert.deepEqual(args,{boardId,configEntityId});
      if(options.error) throw options.error;
      return rows;
    },
  });
  return { calls, tx: tx as unknown as Parameters<typeof read>[0] };
}

test("root and compact nested layer preserve saved Page ID and only normalize the sidecar join",async()=>{
  for(const layerId of [null,folderId]){
    const f=fixture([retired,active],{layerId});
    assert.deepEqual(await read(f.tx,{...binding,layerId}),{
      accountId,boardId,pageId:givenId,layerId,configEntityId,lifetimeId,
    });
    assert.deepEqual(f.calls.at(-1),{boardId,configEntityId});
  }
});

test("never bind a missing, retired-only or replaced generation to an older grant",async()=>{
  for(const rows of [[],[retired],[{...active,lifetimeId:earlier}]]){
    const f=fixture(rows);
    await assert.rejects(read(f.tx,binding),PageLifetimeUnavailable);
  }
  const f=fixture([active]);
  await assert.rejects(read(f.tx,{...binding,expectedLifetimeId:""}),PageLifetimeUnavailable);
  assert.equal(f.calls.length,0);
});

test("reject multiple active rows, reused retired lifetime or an inconsistent sidecar row",async()=>{
  for(const rows of [
    [active,{...retired,active:true}],
    [{...retired,lifetimeId:lifetimeId.toUpperCase()},active],
    [{...active,configEntityId:uuid("9")}],
    [{...active,boardId:uuid("9")}],
    [{...active,lifetimeId:givenId}],
  ]) await assert.rejects(read(fixture(rows).tx,binding),PageLifetimeUnavailable);
});

test("stop before ledger lookup for an unauthorized Viewer or a Jazz alias supplied as Page ID",async()=>{
  for(const [f,b] of [
    [fixture([active],{member:false}),binding],
    [fixture([active]),{...binding,pageId:configEntityId}],
  ] as const){
    await assert.rejects(read(f.tx,b),PageCanonicalUnavailable);
    assert.ok(f.calls.every(args=>!("configEntityId" in (args as object))));
  }
});

test("a ledger read failure is not reported as stale or revoked",async()=>{
  const fault=new Error("temporary Jazz failure");
  await assert.rejects(read(fixture([active],{error:fault}).tx,binding),e=>e===fault);
});

test("first-party discovery selects the canonical saved Note without a client Page ID",async()=>{
  for(const layerId of [null,folderId]){
    const f=fixture([retired,active],{layerId});
    assert.deepEqual(await discover(f.tx,{accountId,boardId,layerId}),{
      accountId,boardId,pageId:givenId,layerId,configEntityId,lifetimeId,
    });
    assert.deepEqual(f.calls.at(-1),{boardId,configEntityId});
  }
  await assert.rejects(discover(fixture([retired]).tx,{accountId,boardId,layerId:null}),PageLifetimeUnavailable);
});
