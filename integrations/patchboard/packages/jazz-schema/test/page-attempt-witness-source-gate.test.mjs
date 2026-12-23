import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const BASE="06f232a77de37fcec7ed543483aa4dcfdde04c92";
const dir=new URL("../",import.meta.url);
const prefix="integrations/patchboard/packages/jazz-schema/";
const schema=readFileSync(new URL("schema.ts",dir),"utf8");
const policy=readFileSync(new URL("private-permissions.ts",dir),"utf8");
const blob=s=>createHash("sha1").update("blob "+Buffer.byteLength(s)+"\0").update(s).digest("hex");
function pristine(name,sha){
  const source=execFileSync("git",["show",BASE+":"+prefix+name],{cwd:dir,encoding:"utf8"});
  assert.equal(blob(source),sha,`${name} preimage is not the expected pinned source`);
  return source;
}
const oldSchema=pristine("schema.ts","eb697bce898d33230b57d0508bb29b80f6763f6c");
const oldPolicy=pristine("private-permissions.ts","d2d190701d3cf06b6ba5590423e53907498751f6");
const marker=/^  \/\/ Private attempt witness for one already reserved Page Save\. Physical id is\n  \/\/ its original lease UUID, never a business requestId\. No inferred backfill\.\n  pagePersonalSaveAttempts: s\.table\(\{\n([\s\S]*?)\n  \}\)\.indexOnly\(\["admissionId"\]\),\n/m;
const denyLine="  pagePersonalSaveAttempts: { read: false, insert: false, update: false, delete: false },\n";
const field=/([A-Za-z0-9]+): s\.(uuid|string|int|float|boolean)\(\)(\.optional\(\))?,/g;
const expected={
  admissionId:"uuid",accountId:"uuid",boardId:"uuid",membershipEpoch:"uuid",lifetimeId:"uuid",
  grantId:"string",subjectId:"string",clientId:"string",resource:"string",authorityStoreId:"string",
  pageId:"string",layerId:"string?",requestId:"string",fingerprint:"string",
  grantVersion:"int",expectedVersion:"int",version:"int",openedAtMs:"float",
  changed:"boolean",businessReplay:"boolean",
};
function unpatch(got,one) {
  assert.equal(got.split(one).length,2,"new additive ACL must occur exactly once");
  return got.replace(one,"");
}
function verify(compiled,privateSource) {
  const match=marker.exec(compiled);
  assert.ok(match,"missing exact allowed witness declaration and narrow index");
  const entries=[...match[1].matchAll(field)];
  assert.equal(entries.length,Object.keys(expected).length,"number of witness fields");
  assert.equal(match[1].replace(field,"").trim(),"","unexpected DSL in witness");
  assert.deepEqual(Object.fromEntries(entries.map(([,key,kind,opt])=>[key,kind+(opt?"?":"")])),expected);
  // Source gate, not a compilation or runtime test: after removing the
  // allowlisted additions, all previous tables and access rules are byte exact.
  assert.equal(unpatch(compiled.replace(marker,""),denyLine),oldSchema,"old table or public policy changed");
  assert.equal(unpatch(privateSource,denyLine),oldPolicy,"old private policy changed");
}

test("one additive attempt table, exact field types, eight explicit denials, old source byte-identical",()=>{
  verify(schema,policy);
});
test("source gate rejects edits to old schema or old private/public ACL",()=>{
  assert.throws(()=>verify(schema.replace("pagePersonalSettings: s.table","otherSettings: s.table"),policy));
  assert.throws(()=>verify(schema.replace("pagePersonalSettings: { read: false","pagePersonalSettings: { read: true"),policy));
  assert.throws(()=>verify(schema,policy.replace("pagePersonalSettings: { read: false","pagePersonalSettings: { read: true")));
});
test("source gate rejects broadened witness operations in both policies",()=>{
  for(const op of ["read","insert","update","delete"]){
    const changed=denyLine.replace(op+": false",op+": true");
    assert.throws(()=>verify(schema.replace(denyLine,changed),policy));
    assert.throws(()=>verify(schema,policy.replace(denyLine,changed)));
  }
});
test("source gate rejects folded identity, narrower timestamps and receipt defaults",()=>{
  for(const bad of [
    schema.replace("openedAtMs: s.float()","openedAtMs: s.int()"),
    schema.replace("layerId: s.string().optional()","layerId: s.uuid()"),
    schema.replace("businessReplay: s.boolean(),","businessReplay: s.boolean().default(true),"),
    schema.replace('}).indexOnly(["admissionId"]),','}).indexOnly(["requestId"]),'),
  ]) assert.throws(()=>verify(bad,policy));
});
