import test from "node:test";
import assert from "node:assert/strict";
import { PageCanonicalUnavailable, resolveCanonicalPageInTransaction as resolve } from "./canonical-page.ts";

const orig = (c: string) => c.repeat(32);
const uuid = (id: string) => [id.slice(0,8),id.slice(8,12),id.slice(12,16),id.slice(16,20),id.slice(20)].join("-");
const accountId = uuid(orig("a")), boardId = uuid(orig("b")), other = uuid(orig("e"));
const pageId = orig("1"), layerId = orig("2"), cardId = orig("3"), frameId = orig("4");
const root = { accountId, boardId, pageId, layerId: null };
const scoped = { ...root, layerId };
const config = { blocks: [{ blockId: "one", entityId: cardId, fields: ["title"] }] };
const title = "DIM0 Community Page";
function node(id: string, label: string, opts: { parent?: string|null; type?: string; cfg?: unknown;
  sheet?: string; graphUid?: string; board?: string; deleted?: boolean; geom?: boolean } = {}) {
  const { parent = null, type = "text", cfg = "", graphUid = boardId, geom = false } = opts;
  return { id: uuid(id), boardId: opts.board ?? boardId, updatedBy: accountId, version: 1, deleted: opts.deleted ?? false,
    kind: "node", payload: { id, graphUid, parentId: parent, type: "note", label: { markdown: label },
      content: { markdown: typeof cfg === "string" ? cfg : JSON.stringify(cfg) }, style: { type },
      ...(opts.sheet ? { sheetParentId: opts.sheet } : {}), ...(geom ? { properties: {
        nodePosition: { position: { x: 0, y: 1 } }, nodeSize: { size: { width: 3, height: 4 } } } } : {}) } };
}
const board = { id: boardId, ownerId: other, visibility: "private" };
const member = { boardId, userId: accountId, role: "viewer" };
const card = node(cardId, "A"), page = node(pageId, title, { cfg: config });
type Row = ReturnType<typeof node>;
// An ordered fake serializable reader; the resolver still builds its real Jazz query expressions.
// No Db, SDK, grant issuer, data plane, or fixture below establishes native permission semantics.
function tx(rows: Row[], options: { board?: typeof board | null; members?: typeof member[];
  folders?: Row[]; error?: Error } = {}) {
  const b = options.board === undefined ? board : options.board;
  const members = options.members ?? [member];
  const ones: unknown[] = [b, ...(options.folders ?? [])];
  const alls: unknown[] = b?.ownerId === accountId ? [rows] : [members,rows];
  return { async one() { if (options.error) throw options.error; assert.ok(ones.length); return ones.shift(); },
    async all() { assert.ok(alls.length); return alls.shift(); } } as unknown as Parameters<typeof resolve>[0];
}
const denied = (p: Promise<unknown>) => assert.rejects(p, PageCanonicalUnavailable);
test("saved note original ID, not generated config ID, storage UUID or root", async () => {
  assert.deepEqual(await resolve(tx([page, card]),root), { accountId, boardId, pageId });
  await denied(resolve(tx([page, card]), { ...root, pageId: uuid(pageId) }));
  await denied(resolve(tx([page, card]), { ...root, pageId: layerId }));
});
test("duplicate marker, invalid JSON, malformed/unknown and unresolved references deny", async () => {
  await denied(resolve(tx([card,page,node(orig("9"),title,{cfg:"{"})]),root));
  for (const cfg of ["{",null,{}, {template:"unregistered"}, {blocks:[]},
    {blocks:[{ blockId:"foo",entityId:orig("7"),fields:["text"] }]}, {...config,unrecognized:true},
    {blocks:[{blockId:"one",entityId:cardId,fields:["title","title"]}]}])
    await denied(resolve(tx([card,node(pageId,title,{cfg})]),root));
});
test("Applet-only, Sheet, deleted, wrong graph, board or layer cannot bind", async () => {
  for (const opts of [{ type:"applet" },{ sheet:orig("c") },{deleted:true},{graphUid:other},{board:other},{parent:layerId}])
    await denied(resolve(tx([card,node(pageId,title,{cfg:config,...opts})]),root));
});
test("role changes preserving human membership keep key; revoke and public context deny", async () => {
  for (const role of ["viewer","editor","admin"])
    assert.equal((await resolve(tx([card,page], { members:[{...member,role}] }),root)).pageId,pageId);
  assert.equal((await resolve(tx([card,page],{board:{...board,ownerId:accountId},members:[]}),root)).accountId,accountId);
  for (const m of [[],[member,member],[{...member,userId:other}],[{...member,role:"agent"}]])
    await denied(resolve(tx([card,page],{members:m}),root));
  await denied(resolve(tx([card,page],{board:{...board,visibility:"public"}}),root));
  await denied(resolve(tx([card,page],{board:null}),root));
});
test("nested Page requires exact live folder ancestry, not its storage alias",async () => {
  const folder=node(layerId,"Layer",{type:"folder"});
  const rows=[node(pageId,title,{parent:layerId,cfg:config}),node(cardId,"A",{parent:layerId})];
  assert.equal((await resolve(tx(rows,{folders:[folder]}),scoped)).pageId,pageId);
  await denied(resolve(tx(rows,{folders:[folder]}),{...scoped,layerId:uuid(layerId)}));
  await denied(resolve(tx(rows,{folders:[node(layerId,"Layer",{type:"text"})]}),scoped));
  await denied(resolve(tx(rows,{folders:[node(layerId,"Layer",{type:"folder",graphUid:other})]}),scoped));
  await denied(resolve(tx(rows,{folders:[folder]}),{...scoped,pageId:layerId}));
});
test("supported frame templates require existing live same-layer frame and valid configuration",async () => {
  const frame=node(frameId,"frame",{type:"slide",geom:true});
  for (const cfg of [{template:"performance-queue",frameId},{template:"catalog",frameId,prefix:"red"},
    {template:"schedule",frameId,timeZone:"UTC"},{template:"chronicle",frameId,timeZone:"UTC"}]) {
    const p=node(pageId,title,{cfg});
    assert.equal((await resolve(tx([p,frame]),root)).pageId,pageId);
    await denied(resolve(tx([p,node(frameId,"frame",{type:"slide",parent:layerId,geom:true})]),root));
  }
  for(const cfg of [{template:"catalog",frameId,prefix:123},{template:"schedule",frameId,timeZone:"not/a_zone"}])
    await denied(resolve(tx([node(pageId,title,{cfg}),frame]),root));
});
test("storage failure is indeterminate, not reported as canonical withdrawal",async () => {
  const error=new Error("reader temporarily unavailable");
  await assert.rejects(resolve(tx([page,card],{error}),root),e=>e===error);
});
