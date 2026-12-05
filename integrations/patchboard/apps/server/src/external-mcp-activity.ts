import {randomUUID} from "node:crypto";

export type ObservedTool="create_canvas_entity"|"update_canvas_entity";
export type ObservedResult="committed"|"replayed"|"failed"|"unknown";
export type LocalActivitySnapshot=Readonly<{
  board_id:string;epoch:string;seq:number;status:"idle"|"active"|"recent"|"unknown";
  active_count:number;last_tool?:ObservedTool;last_result?:ObservedResult;
}>;
export type LocalActivityHandle={complete:(result:ObservedResult)=>void;close:()=>void};
type Entry={open:Map<symbol,{tool:ObservedTool;startedAt:number}>;lastAt:number;uncertain:boolean;last?:{tool:ObservedTool;result:ObservedResult}};
type Options={epoch:string;now:()=>number;staleAfterMs:number;maxBoards:number;maxHandlesPerBoard:number};

/** Single-process bounded observation projection. A record is not an entitlement,
 * grant, run, protected write lease or second source of board truth.
 * Missing telemetry always means unknown, never idle or stopped. */
export function createLocalActivityTracker(options:Options){
  const {epoch,now,staleAfterMs,maxBoards,maxHandlesPerBoard}=options;
  if(!epoch||![staleAfterMs,maxBoards,maxHandlesPerBoard].every(v=>Number.isSafeInteger(v)&&v>0))throw Error("Invalid tracker bounds");
  const entries=new Map<string,Entry>();
  let seq=0,previousTime=-Infinity;
  const time=()=>{
    const value=now();
    if(!Number.isFinite(value)||value<previousTime)throw Error("Invalid observation clock");
    previousTime=value;return value;
  };
  const prune=(at:number)=>{
    for(const [board,entry] of entries)if(entry.open.size===0&&at-entry.lastAt>=staleAfterMs)entries.delete(board);
  };
  function begin(boardId:string,tool:ObservedTool):LocalActivityHandle|null{
    if(!boardId||!["create_canvas_entity","update_canvas_entity"].includes(tool))return null;
    const at=time();prune(at);
    let entry=entries.get(boardId);
    if(!entry){
      if(entries.size>=maxBoards)return null;
      entry={open:new Map(),lastAt:at,uncertain:false};entries.set(boardId,entry);
    }
    const fixed=entry;
    if(fixed.open.size>=maxHandlesPerBoard){
      fixed.uncertain=true;fixed.lastAt=at;return null;
    }
    const handle=Symbol();
    fixed.open.set(handle,{tool,startedAt:at});fixed.lastAt=at;
    const complete=(result:ObservedResult)=>{
      if(!fixed.open.has(handle))return;
      if(!["committed","replayed","failed","unknown"].includes(result))result="unknown";
      const endedAt=time();
      fixed.open.delete(handle);fixed.lastAt=endedAt;
      if(result==="unknown")fixed.uncertain=true;
      fixed.last={tool,result};
    };
    return {complete,close:()=>complete("unknown")};
  }
  function snapshot(boardId:string):LocalActivitySnapshot{
    const at=time();prune(at);
    const entry=entries.get(boardId);
    if(seq>=Number.MAX_SAFE_INTEGER)throw Error("Observation sequence exhausted");
    const base={board_id:boardId,epoch,seq:++seq};
    if(!entry)return {...base,status:"unknown",active_count:0};
    const fresh=[...entry.open.values()].filter(call=>at-call.startedAt<staleAfterMs);
    const stale=fresh.length!==entry.open.size;
    const unknown=entry.uncertain||stale;
    return {...base,status:unknown?"unknown":fresh.length?"active":entry.last?"recent":"idle",active_count:fresh.length,
      ...(entry.last?{last_tool:entry.last.tool,last_result:unknown?"unknown":entry.last.result}:{})};
  }
  return {begin,snapshot};
}
/** Consumers explicitly bind an authorized board and fresh tracker epoch.
 * Never adopt an old epoch/sequence or cross-board response automatically. */
export function acceptLocalActivitySnapshot(previous:LocalActivitySnapshot|null,next:LocalActivitySnapshot,boardId:string,epoch:string):LocalActivitySnapshot|null{
  if(next.board_id!==boardId||next.epoch!==epoch||!Number.isSafeInteger(next.seq)||next.seq<1)return previous;
  if(previous&&(previous.board_id!==boardId||previous.epoch!==epoch||next.seq<=previous.seq))return previous;
  return next;
}

type Tracker=Pick<ReturnType<typeof createLocalActivityTracker>,"begin">;
const bestEffort=(effect:()=>void)=>{try{effect()}catch{/* telemetry cannot affect the operation */}};
/** Only call AFTER independent scope, board and role admission. Explicit
 * classification from actual domain outcome; exceptions default uncertain.
 * A telemetry failure must not mask a successful value or original error. */
export async function observeAuthorizedLocalCall<T>(tracker:Tracker,boardId:string,tool:ObservedTool,operation:()=>Promise<T>,
  classify:(result:T)=>ObservedResult,classifyError?:(error:unknown)=>ObservedResult):Promise<T>{
  let handle:LocalActivityHandle|null=null;
  try{handle=tracker.begin(boardId,tool)}catch{/* best effort */}
  try{
    const result=await operation();
    bestEffort(()=>{if(handle)handle.complete(classify(result))});
    return result;
  }catch(error){
    bestEffort(()=>handle?.complete(classifyError?classifyError(error):"unknown"));
    throw error;
  }finally{bestEffort(()=>handle?.close())}
}

export type ExternalMcpActivityTracker=ReturnType<typeof createLocalActivityTracker>;

/** One instance per explicitly opted-in local process. No production config
 * is mutated and the projection never authorizes or participates in writes. */
export function configuredLocalMcpActivity(origin:string,flag:string|undefined):ExternalMcpActivityTracker|undefined{
  if(flag!=="1")return undefined;
  const url=new URL(origin);
  if(!["localhost","127.0.0.1","[::1]"].includes(url.hostname)&&!url.hostname.endsWith(".localhost"))return undefined;
  return createLocalActivityTracker({epoch:randomUUID(),now:()=>performance.now(),staleAfterMs:10_000,maxBoards:256,maxHandlesPerBoard:32});
}

/** The domain calls prepared only after its transactional permission and
 * validation checks. A retry can prepare twice but owns exactly one handle.
 * A success is the canonical domain return after wait(), never HTTP 200. */
export async function observePreparedMcpWrite<T>(tracker:Tracker|undefined,boardId:string,tool:ObservedTool,
  operation:(prepared?:()=>void)=>Promise<T>):Promise<T>{
  if(!tracker)return operation();
  let attempted=false;
  let handle:LocalActivityHandle|null=null;
  const prepared=()=>{
    if(attempted)return;
    attempted=true;
    bestEffort(()=>{handle=tracker.begin(boardId,tool)});
  };
  // Explicit getter avoids treating a callback-assigned handle as constant null.
  const current=()=>handle as LocalActivityHandle|null;
  try{
    const result=await operation(prepared);
    bestEffort(()=>current()?.complete("committed"));
    return result;
  }catch(error){
    bestEffort(()=>current()?.complete("unknown"));
    throw error;
  }finally{bestEffort(()=>current()?.close())}
}
