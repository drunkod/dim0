"""Install atomic native receipt publication only in a fresh qualified Mac sandbox."""
from pathlib import Path
import sys
repo = Path(sys.argv[1]).resolve(strict=True)
assert repo.name == "native-repo" and repo.parent.name.startswith("dim0-vlad-native.")
src = repo / "integrations/patchboard/apps/server/src"
host = src / 'portable-mac-interpreter.ts'
patch = src / 'canvas-versioned-patch.ts'
core = src / 'projection-core.ts'
assert not core.exists()
s, c = host.read_text(), patch.read_text()
assert 'async function loadLexical(' in s and 'await syncConsole(db,account,r,markdown)' in s

# Extract the exact existing in-transaction mutation body instead of duplicating
# role checks, validation, CAS, note revisions, receipts and audit events.
start = '  const result=await db.serializableTransaction(async tx=>{\n'
end = '\n  });\n    await result.wait({timeoutMs:10000});'
assert c.count(start) == c.count(end) == 1
i, j = c.index(start), c.index(end)
body = c[i+len(start):j]
assert 'await recordNoteRevision(' in body and 'entity.version!==input.expectedVersion' in body
c = c[:i] + '  const result=await db.serializableTransaction(tx=>stageCanvasMarkdown(tx,input,options));' + c[j+len('\n  });'):]
c += """
/** Share the normal typed CAS path inside one private-board transaction. */
export async function stageCanvasMarkdown(
  tx:Parameters<Parameters<Db["serializableTransaction"]>[0]>[0],
  input:CanvasVersionedPatchInput, options:{beforeWriteSubmit?:()=>void}={}
):Promise<CanvasPatchResult>{
  const {entityId:storageId,receiptId,eventId,fingerprint:inputHash}=canvasPatchOperationIdentity(input);
""" + body + "\n}\n"

def sub(a,b):
    global s
    assert s.count(a) == 1, a
    s = s.replace(a,b)

sub('import {patchCanvasMarkdown} from "./canvas-versioned-patch.ts";', '''import {stageCanvasMarkdown} from "./canvas-versioned-patch.ts";
import {jazzCanvasStorageId,projectCanvasEntity} from "./canvas-entity-service.ts";
import {createDispatchGate,hydrate,latest,targets,validateFeed,publishAtomically,type VerifiedReceipt} from "./projection-core.ts";
import {readdir} from "node:fs/promises";''')
a=s.index('async function syncConsole(')
b=s.index('\nconst modeName=',a)
s=s[:a]+s[b:]
a=s.index('async function setSheet(')
b=s.index('async function success(',a)
s=s[:a]+r'''
const orderDir=join(lexicalDir,"dispatch-order");
type Tx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
type Draft={id:string;kind:"sheet"|"applet";version:number;before:string;after:string};

/** Stable per-store ordering only; no cached receipt or artifact is trusted here. */
async function reserveOrder(db:Db,account:string,execution:string){
  const eligible=(await canvasBoardRole(db,board,account))!=="viewer";
  await mkdir(orderDir,{recursive:true,mode:0o700});
  let i=Math.max(0,...(await readdir(orderDir)).map(n=>Number(n)).filter(n=>Number.isSafeInteger(n)))+1;
  for(;;i++){
    if(!Number.isSafeInteger(i))throw Error("Invalid order");
    try{
      await writeFile(join(orderDir,String(i)),JSON.stringify({execution,eligible,board}),{flag:"wx",mode:0o600});
      return eligible;
    }catch(error){if((error as NodeJS.ErrnoException).code!=="EEXIST")throw error;}
  }
}

/** Re-read the canonical completed set; uncommitted reservation gaps do not count. */
async function activeRuns(reader:Pick<Db,"all">){
  const rows=await reader.all(app.portableAnalyzerRuns.where({boardId:board}));
  const orders=new Map<string,{generation:number;eligible:boolean}>();
  for(const file of await readdir(orderDir)){
    if(!/^[1-9]\d*$/.test(file))throw Error("Invalid dispatch key");
    const entry=JSON.parse(await readFile(join(orderDir,file),"utf8"));
    if(entry.board!==board||typeof entry.eligible!=="boolean"||orders.has(entry.execution))throw Error("Invalid dispatch order");
    orders.set(runUUID.parse(entry.execution),{generation:Number(file),eligible:entry.eligible});
  }
  return latest(rows.flatMap(r=>{
    const order=orders.get(r.executionId);
    if(!order||r.status!=="completed"||r.boardId!==board)throw Error("Unranked receipt");
    return order.eligible?[{id:r.id,generation:order.generation,mode:r.mode,executionId:r.executionId}]:[];
  }));
}

/** Revalidate each file by canonical ID, not native-runs.json or caller input. */
async function verified(db:Db,account:string,row:Awaited<ReturnType<typeof activeRuns>>[number]){
  const repository=createPrototypeAnalyzerStore(db,board);
  const reports=await Promise.all((["impact.json","impact-report.html","impact-details.json"] as const).map(async name=>{
    const item=await repository.read(account,row.id,name);
    if(item.filename!==name||item.runId!==row.id)throw Error("Inconsistent report");
    return {name,bytes:item.byteLength,sha256:item.sha256,producer:"Статический анализ XML/BSL"};
  }));
  for(const f of await loadLexical(row.executionId))
    reports.push({name:f.name,bytes:f.bytes,sha256:f.sha256,producer:"Лексический разбор BSL"});
  const label=modeName(row.mode);
  const receipt:VerifiedReceipt={id:row.id,mode:row.mode==="demo"?"demo":"prepared",label:label+" · "+row.id,
    generation:row.generation,verified:true,artifacts:reports.map(f=>({fileName:f.name,receiptId:row.id,bytes:f.bytes,producer:f.producer}))};
  const text=["## "+label+" — SUCCESS","Run: "+row.id,"Порядок запуска: "+row.generation,
    ...(row.mode==="run"?["Prepared: подготовленные синтетические файлы."]:[]),
    ...reports.slice().sort((a,b)=>Number(b.name.endsWith(".html"))-Number(a.name.endsWith(".html"))).map(f=>"- ["+label+" · "+f.name+"]("+reportUrl(row.id,f.name)+") — "+f.bytes+" bytes, SHA-256 "+f.sha256)].join("\n\n");
  return {receipt,text};
}

/** The Sheet and all twelve Applets advance together or none advances. */
async function reconcile(db:Db,account:string,pause=false){
  await admit(db,account);
  if(await canvasBoardRole(db,board,account)==="viewer")throw new CanvasPermissionDenied();
  if(!isAbsolute(consoleTemplate))throw Error("No board console");
  const index=JSON.parse(await readFile(join(root,"..","native-evidence.json"),"utf8"));
  const views=targets(index,board,sheet,consoleId);
  const runs=await activeRuns(db);
  const verifiedRows=pause?[]:await Promise.all(runs.map(r=>verified(db,account,r)));
  const receipts=verifiedRows.map(v=>v.receipt);
  if(!pause)validateFeed(receipts);
  const plan:Draft[]=[];
  const prepare=async(id:string,parent:string,kind:"sheet"|"applet",source:string)=>{
    const entity=await getCanvasEntity(db,board,account,id);
    if(!entity||entity.kind!=="node"||entity.payload.graphUid!==board||entity.payload.parentId!==parent||
      (entity.payload.style as {type?:string}|undefined)?.type!==kind)throw Error("Wrong projection target");
    const before=(entity.payload.content as {markdown:string}).markdown;
    const after=kind==="sheet"?source:hydrate(source,before,receipts,pause);
    if(kind==="sheet"&&before!==index.initialReceipt&&before!==after){
      const parts=before.split("\n\n<!-- managed-sha256: ");
      if(parts.length!==2||parts[1]!==sha(Buffer.from(parts[0]!))+" -->")throw Error("Receipt Sheet manually edited");
    }
    plan.push({id,version:entity.version,before,after,kind});
  };
  const doc=pause?"# Сверка квитанций\n\nДо подтверждения всех 12 Applet действия по предыдущему снимку заблокированы.":"# Portable Pipeline 0.1 — Mac Code Interpreter\n\nСначала прочтите два HTML, затем сверьте три JSON одного ID. Demo и Prepared используют один синтетический пример. Подтверждены только статический анализ XML/BSL и лексический разбор BSL. Все шесть действий пульта — макет.\n\n"+verifiedRows.map(v=>v.text).join("\n\n");
  await prepare(sheet,index.mainFolder,"sheet",doc+"\n\n<!-- managed-sha256: "+sha(Buffer.from(doc))+" -->");
  await prepare(consoleId,index.mainFolder,"applet",await readFile(consoleTemplate,"utf8"));
  for(const view of views){
    const m=JSON.parse(await readFile(join(root,"..","manifests","vlad-native-"+view.variant+".json"),"utf8"));
    const n=m.nodes.find((v:{kind:string})=>v.kind==="applet");
    if(m.id!==view.variant||!n||view.nodes[n.key]!==view.focus)throw Error("Inspector mismatch");
    await prepare(view.focus,view.folder,"applet",n.source);
  }
  await publishAtomically<Tx>(plan,async body=>{
    const result=await db.serializableTransaction(body);
    if(plan.some(p=>p.before!==p.after))await result.wait({timeoutMs:20000});
  },async tx=>{
    await checkAccess(tx,board,account,true);
    const b=await tx.one(app.boards.where({id:board}));
    if(b?.visibility!=="private")throw new CanvasPermissionDenied();
    if(JSON.stringify(await activeRuns(tx))!==JSON.stringify(runs))throw new CanvasConflict();
  },async(tx,row)=>{
    const entity=await tx.one(app.canvasEntities.where({id:jazzCanvasStorageId(row.id),deleted:false}));
    if(!entity||entity.boardId!==board||entity.version!==row.version)throw new CanvasConflict();
  },async(tx,row)=>{
    await stageCanvasMarkdown(tx,{boardId:board,actorId:account,id:row.id,expectedVersion:row.version,requestId:randomUUID(),
      patch:row.kind==="sheet"?{content_markdown:row.after}:{applet_source:row.after}});
  });
  for(const row of plan){
    const entity=await getCanvasEntity(db,board,account,row.id);
    if(!entity||(entity.payload.content as {markdown:string}).markdown!==row.after)throw Error("Projection readback differs");
  }
  return {receipts:receipts.map(r=>({id:r.id,mode:r.mode,generation:r.generation})),changed:plan.filter(p=>p.before!==p.after).length,verifiedTargets:plan.length};
}
async function setSheet(db:Db,account:string,r:Completed){
  if(await canvasBoardRole(db,board,account)==="viewer")return "viewer-read-only";
  const result=await reconcile(db,account);
  return result.receipts.some(row=>row.id===r.runId)?"updated":"superseded";
}
''' + s[b:]
sub('const reports=await Promise.all((["impact.json"', 'const reports:{name:string;bytes:number;sha256:string;producer:string}[]=await Promise.all((["impact.json"')
sub('jazzCanvasStorageId,projectCanvasEntity','jazzCanvasStorageId')
sub(' // Never repeat the optional shared Sheet write on a confirmed request.', ' // Restore canonical projections on replay, never redispatch Python.')
sub('let active=false;', 'const gate=createDispatchGate();')
sub('if(active)return json({error:"BUSY"},429);','if(!gate.take())return json({error:"BUSY"},429);')
sub('tickets.delete(token);active=true;', 'tickets.delete(token);')
sub('   active=false;', '   gate.release();')
sub('async function replay(db:Db,account:string,r:Completed){','async function replay(db:Db,account:string,r:Completed,inDispatch=false){')
sub('if(completed)return await replay(db,account,completed);','if(completed)return await replay(db,account,completed,true);')
sub(' return success(r,await canvasBoardRole(db,board,account)==="viewer"?"viewer-read-only":"not-updated-reconcile",0,true);',
    ''' if(!inDispatch&&!gate.take())return json({error:"BUSY"},429);
 try{return await success(r,await setSheet(db,account,r).catch(()=>"not-updated-reconcile"),0,true);}
 finally{if(!inDispatch)gate.release();}''')
sub('   staging=target;', '   if(await reserveOrder(db,account,executionId))await reconcile(db,account,true);\n   staging=target;')
sub('u.pathname===route+"capabilities"||','u.pathname===route+"reconcile"||u.pathname===route+"capabilities"||')
sub('[route+"authorize",route+"run"]','[route+"authorize",route+"run",route+"reconcile"]')
sub('  const input=command.parse(', '''  if(path===route+"reconcile"){
   if(raw!=="{}")return json({error:"NO_INPUT_EXPECTED"},400);
   if(!gate.take())return json({error:"BUSY"},429);
   try{return json(await reconcile(db,account));}
   finally{gate.release();}
  }
  const input=command.parse(''')
sub('files:files.filter(f=>!f.name.startsWith("bsl-"))', 'files:files.filter((f):f is typeof f & {name:"impact.json"|"impact-report.html"|"impact-details.json"}=>!f.name.startsWith("bsl-"))')
state=src/'applet-state-service.ts'
u=state.read_text()
needle='    await assertApplet(tx, input.boardId, input.noteId);'
assert u.count(needle)==1
u='import {acceptsState} from "./projection-core.ts";\n'+u.replace(needle,needle+'''
    if(input.boardId===process.env.DIM0_268_PORTABLE_BOARD_ID){
      const note=await tx.one(app.canvasEntities.where({id,deleted:false}));
      const source=(note?.payload as {content?:{markdown?:string}})?.content?.markdown;
      if(typeof source!=="string"||!acceptsState(source,input.value as Record<string,unknown>))throw new CanvasConflict();
    }''')
state.write_text(u)
core.write_text(Path(__file__).with_name('projection-core.ts').read_text())
patch.write_text(c)
host.write_text(s)
