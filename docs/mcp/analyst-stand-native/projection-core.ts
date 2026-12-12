/** Pure publication invariants, also used by the deterministic race tests. */
export const feedViews = ["05","06","07","08","09","15","16","17","18","19","22"];
export const names = ["impact.json","impact-report.html","impact-details.json","bsl-analysis.json","bsl-analysis.html"] as const;
type Target = {variant:string; focus:string; folder:string; nodes:Record<string,string>};
type Index = {private:boolean; board:string; console:string; mainFolder:string; sheet:string; index:Target[]};
type Ranked = {id:string; generation:number; mode:string};
type Artifact = {fileName:string; receiptId:string; bytes:number; producer:string};
export type VerifiedReceipt = {id:string; mode:"demo"|"prepared"; label:string; verified:true; artifacts:Artifact[]; generation:number};
const uid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Validate every address before loading templates or submitting a single write. */
export function targets(index:Index, board:string, sheet:string, consoleId:string) {
  const all=index.index;
  const ids=[board,sheet,consoleId,index.mainFolder,...all.flatMap(v=>[v.folder,v.focus])];
  if(index.private!==true||index.board!==board||index.sheet!==sheet||index.console!==consoleId||
     ids.some(id=>!uid.test(id))||new Set(ids).size!==ids.length||all.length!==24||
     !Array.from({length:24},(_,i)=>String(i+1).padStart(2,"0")).every(k=>all.some(v=>v.variant===k)))
    throw Error("Scope index mismatch");
  return feedViews.map(number=>all.find(v=>v.variant===number)!);
}

/** Logical order is reserved before dispatch, never inferred from completion or wall time. */
export function latest<T extends Ranked>(rows:T[]) {
  if(rows.some(r=>!uid.test(r.id)||!Number.isSafeInteger(r.generation)||r.generation<1||!["demo","run"].includes(r.mode))||
     new Set(rows.map(r=>r.id)).size!==rows.length||new Set(rows.map(r=>r.generation)).size!==rows.length)
    throw Error("Corrupt canonical order");
  return ["demo","run"].flatMap(mode=>rows.filter(r=>r.mode===mode).sort((a,b)=>b.generation-a.generation).slice(0,1));
}

/** The server must prove an exact 3+2 set for every projected ID. */
export function validateFeed(rows:VerifiedReceipt[]){
  if(![1,2].includes(rows.length)||new Set(rows.map(r=>r.mode)).size!==rows.length||new Set(rows.map(r=>r.id)).size!==rows.length||
     new Set(rows.map(r=>r.generation)).size!==rows.length)throw Error("Ambiguous receipt set");
  for(const r of rows){
    if(!uid.test(r.id)||!Number.isSafeInteger(r.generation)||r.generation<1||!["demo","prepared"].includes(r.mode)||r.verified!==true||
       r.label!==(r.mode==="demo"?"Demo":"Prepared")+" · "+r.id||r.artifacts.length!==names.length||
       !names.every(name=>r.artifacts.some(a=>a.fileName===name&&a.receiptId===r.id&&Number.isSafeInteger(a.bytes)&&a.bytes>0)))
      throw Error("Incomplete receipt");
  }
}

/** Visible, non-interactive state applied to all 12 targets before dispatch. */
export const pausedSource='<Widget><Card><CardTitle>Сверка квитанций</CardTitle><CardContent><p>Действия заблокированы до подтверждения всех пяти файлов и обновления видов. После синхронизации обновите доску. Предыдущие решения сохранены.</p></CardContent></Card></Widget>';

/** A tab holding the old UI may not save a result during a pause, or apply an old binding to a new snapshot. */
export function acceptsState(source:string,value:Record<string,unknown>){
  if(source===pausedSource)return false;
  const marker=source.match(/(?:"receipts"|receipts|verifiedReceipts):\s*\[/);
  if(!marker)return true;
  const start=marker.index!+marker[0].length-1;
  let end=start,depth=0;
  do{
    if(source[end]==="[")depth++;
    if(source[end]==="]")depth--;
    end++;
  }while(depth>0&&end<source.length);
  const rows=JSON.parse(source.slice(start,end)) as VerifiedReceipt[];
  if(rows.length)validateFeed(rows);
  // 16 and 17 also use receipt as an editable draft. A negative decision needs no valid ID.
  const unbound=("sourceRef" in value || "anchor" in value) &&
    value.decision!=="approved" && !value.sent && value.outcome!=="approved" && value.outcome!=="released";
  const bound=value.run??value.attached??value.attachedRun??value.linked??(unbound?"":value.receipt);
  return !bound||(typeof bound==="string"&&rows.some(r=>r.id===bound.trim()));
}

/** Outside the reserved feed literal, the Applet must still match its seeded source. */
export function hydrate(template:string, current:string, rows:VerifiedReceipt[],pause=false){
  if(!pause)validateFeed(rows);
  if(current===pausedSource)current=template;
  const hits=[...template.matchAll(/(?:"receipts"|receipts|verifiedReceipts):\s*\[\]/g)];
  if(hits.length!==1)throw Error("Ambiguous feed marker");
  const marker=hits[0]!, pos=marker.index!+marker[0].length-2;
  const before=template.slice(0,pos),after=template.slice(pos+2);
  if(!current.startsWith(before)||!current.endsWith(after))throw Error("Applet edited outside its projection");
  const old=JSON.parse(current.slice(before.length,current.length-after.length));
  if(!Array.isArray(old))throw Error("Malformed old projection");
  if(pause)return pausedSource;
  for(const r of old){
    const fresh=rows.find(v=>v.mode===r.mode);
    if(!fresh)continue;
    if(!Number.isSafeInteger(r.generation)||r.generation>fresh.generation||
       (r.generation===fresh.generation&&fresh.id!==r.id))throw Error("Projection regression");
  }
  const next=before+JSON.stringify(rows)+after;
  if(next.length>16000)throw Error("Projection exceeds Applet limit");
  return next;
}

type PlanRow = {id:string;version:number;before:string;after:string;kind:"sheet"|"applet"};
/** Submit exactly one read-validated transaction. A thrown CAS cancels the entire batch. */
export async function publishAtomically<T>(plan:PlanRow[], transaction:(body:(tx:T)=>Promise<void>)=>Promise<void>,
  checkSnapshot:(tx:T)=>Promise<void>,compare:(tx:T,row:PlanRow)=>Promise<void>,stage:(tx:T,row:PlanRow)=>Promise<void>){
  if(plan.length!==feedViews.length+2||new Set(plan.map(r=>r.id)).size!==plan.length||
    plan.filter(r=>r.kind==="sheet").length!==1)throw Error("Incomplete plan");
  await transaction(async tx=>{
    await checkSnapshot(tx);
    for(const row of plan)await compare(tx,row);
    for(const row of plan)if(row.before!==row.after)await stage(tx,row);
  });
}

/** One isolated server per store. Reserve synchronously before any operation may yield. */
export function createDispatchGate(){
  let taken=false;
  return {
    take():boolean{if(taken)return false;taken=true;return true;},
    release():void{taken=false;}
  };
}
