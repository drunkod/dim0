"""Extend only an isolated, already qualified Mac prototype with read-only
verified receipt projections for native Applets. No private inputs vendored."""
from pathlib import Path
import sys
repo=Path(sys.argv[1]).resolve(strict=True)
assert repo.name=='native-repo' and repo.parent.name.startswith('dim0-vlad-native.')
p=repo/'integrations/patchboard/apps/server/src/portable-mac-interpreter.ts'
s=p.read_text()
a=s.index('async function syncConsole(')
b=s.index('\nconst modeName=',a)
s=s[:a]+r'''type VerifiedReceipt = { id:string, mode:"demo"|"prepared", label:string, verified:true,
  artifacts:{fileName:string,receiptId:string,producer:string,bytes:number}[] };
const expectedNames=["impact.json","impact-report.html","impact-details.json","bsl-analysis.json","bsl-analysis.html"];
const feedViews=new Set(["05","06","07","08","09","15","16","17","18","19","22"]);
async function verifiedReceipt(db:Db,account:string,id:string,label:string):Promise<VerifiedReceipt>{
  uuid.parse(id);
  const row=await db.one(app.portableAnalyzerRuns.where({id}));
  const mode=label==="Demo"?"demo":"prepared";
  if(!row||row.boardId!==board||row.status!=="completed"||row.mode!==(mode==="demo"?"demo":"run"))
    throw Error("Inactive or inconsistent canonical receipt");
  const repository=createPrototypeAnalyzerStore(db,board);
  const artifacts=await Promise.all((["impact.json","impact-report.html","impact-details.json"] as const).map(async name=>{
    const item=await repository.read(account,id,name);
    if(item.filename!==name||item.runId!==id||item.byteLength<1)throw Error("Bad canonical metadata");
    return {fileName:name,receiptId:id,producer:"Статический анализ XML/BSL",bytes:item.byteLength};
  }));
  for(const item of await loadLexical(row.executionId))artifacts.push({fileName:item.name,receiptId:id,producer:"Лексический разбор BSL",bytes:item.bytes});
  if(artifacts.length!==5||new Set(artifacts.map(x=>x.fileName)).size!==5||!expectedNames.every(n=>artifacts.some(a=>a.fileName===n)))
    throw Error("Incomplete or duplicate report set");
  return {id,mode,label:label+" · "+id,verified:true,artifacts};
}
async function updateProjection(db:Db,account:string,id:string,template:string,receipts:VerifiedReceipt[],key:string){
  uuid.parse(id);
  const existing=await getCanvasEntity(db,board,account,id);
  if(!existing||existing.kind!=="node"||existing.payload.style?.type!=="applet"||existing.payload.graphUid!==board)
    throw Error("No scoped native applet");
  const serialized=JSON.stringify(receipts).replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
  const marker=key==="verifiedReceipts"?"verifiedReceipts:[]":"receipts:[]";
  let next=template.replace(marker,key+":"+serialized);
  if(key==="receipts"&&next===template)next=template.replace('"receipts":[]','"receipts":'+serialized);
  if(next===template||next.length>16000)throw Error("Wrong read-only template marker");
  await patchCanvasMarkdown(db,{boardId:board,actorId:account,id,expectedVersion:existing.version,requestId:randomUUID(),patch:{applet_source:next}});
}
async function syncConsole(db:Db,account:string,r:Completed,markdown:string) {
  if(!uuid.safeParse(consoleId).success||!isAbsolute(consoleTemplate))throw Error("No board console");
  const rows=Array.from(markdown.matchAll(/^## (Demo|Prepared) — SUCCESS\s+Run: ([a-f0-9-]{36})/gm));
  if(rows.length<1||rows.length>2||new Set(rows.map(x=>x[1])).size!==rows.length||!rows.some(v=>v[2]===r.runId))throw Error("Sheet receipt mismatch");
  const receipts=await Promise.all(rows.map(v=>verifiedReceipt(db,account,v[2]!,v[1]!)));
  await updateProjection(db,account,consoleId,await readFile(consoleTemplate,"utf8"),receipts,"receipts");
  const index=JSON.parse(await readFile(join(root,"..","native-evidence.json"),"utf8"));
  if(index.board!==board||index.console!==consoleId||index.index.length!==24)throw Error("Scope index mismatch");
  const views=index.index.filter((v:{variant:string})=>feedViews.has(v.variant));
  if(views.length!==feedViews.size)throw Error("Missing native inspector target");
  for(const view of views){
    const manifest=JSON.parse(await readFile(join(root,"..","manifests","vlad-native-"+view.variant+".json"),"utf8"));
    if(manifest.id!==view.variant)throw Error("Native inspector manifest mismatch");
    const applet=manifest.nodes.find((n:{kind:string})=>n.kind==="applet");
    if(typeof applet?.source!=="string")throw Error("Missing native source");
    await updateProjection(db,account,view.focus,applet.source,receipts,view.variant==="05"||view.variant==="15"?"receipts":"verifiedReceipts");
  }
}''' + s[b:]
p.write_text(s)
