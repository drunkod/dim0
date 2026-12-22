import {createHash} from "node:crypto";
/** Pure shared-field policy. This is supplementary prose, not a row/field ACL. */
export const scheduleSlot = "communityScheduleV1" as const;
const object=(v:unknown):Record<string,unknown>|null =>
  v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
export const validSupplement=(v:unknown):v is string =>
  typeof v==="string"&&v.length<=512&&v.trim().length>0;
const readSlot=(v:unknown):string|null=>{
  const slot=object(v);
  return slot&&Object.keys(slot).length===1&&validSupplement(slot.optionalDescription)?slot.optionalDescription:null;
};

/** A generic create cannot assert provenance; a legacy PUT omitting the field must preserve the server's value. */
export function ordinarySchedulePayload<T>(old:Record<string,T>|null,next:Record<string,T>):Record<string,T>|null{
  if(Object.hasOwn(next,scheduleSlot)){
    if(!old||!Object.hasOwn(old,scheduleSlot)||readSlot(old[scheduleSlot])===null||
        readSlot(next[scheduleSlot])!==readSlot(old[scheduleSlot]))return null;
  }
  return old&&Object.hasOwn(old,scheduleSlot)?{...next,[scheduleSlot]:old[scheduleSlot]!}:next;
}

/** Reduce a confirmed full body and typed command to one staged body-class write, never a preview's truncated text. */
export function scheduleFieldWrite(current:unknown,detail:string|null,proposed?:string){
  const markdown=proposed??object(current)?.markdown;
  if(typeof markdown!=="string"||markdown.length>16000||!scheduleTime(markdown)||
      detail!==null&&!validSupplement(detail))return null;
  return {markdown,slot:detail===null?null:{optionalDescription:detail}};
}

/** Canonicalized IDs are passed by the service; order and command domain are independent of JSON key order. */
export function scheduleFingerprint(boardId:string,entityId:string,version:number,configId:string,configVersion:number,
  detail:string|null,proposed?:string){
  return createHash("sha256").update(JSON.stringify(["dim0:community-schedule-patch:v1",
    boardId,entityId,version,configId,configVersion,detail,proposed??null])).digest("hex");
}

type Row={id:string;boardId:string;kind:string;version:number;payload:Record<string,unknown>};
const md=(v:unknown)=>object(v)?.markdown;
const style=(r:Row)=>r.kind==="node"&&r.payload.type==="note"?object(r.payload.style)?.type:undefined;
const ordinary=(r:Row)=>style(r)==="rectangle"||style(r)==="text";
function bounds(r:Row){
  const props=object(r.payload.properties),pos=object(object(props?.nodePosition)?.position),size=object(object(props?.nodeSize)?.size);
  const x=pos?.x,y=pos?.y,w=size?.width,h=size?.height;
  return typeof x==="number"&&typeof y==="number"&&typeof w==="number"&&typeof h==="number"&&
    w>0&&h>0&&[x,y,w,h,x+w,y+h].every(Number.isFinite)?{x,y,w,h}:null;
}
function instant(value:string):number|null{
  const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})$/.exec(value.trim());
  if(!match)return null;
  const wall=match[1]+":"+(match[2]??"00"),normalized=new Date(wall+"Z"),date=new Date(wall+match[3]);
  if(!Number.isFinite(normalized.valueOf())||normalized.toISOString().slice(0,19)!==wall||
    !Number.isFinite(date.valueOf())||date.getUTCFullYear()<0||date.getUTCFullYear()>9999)return null;
  return date.valueOf();
}
function scheduleTime(markdown:unknown){
  if(typeof markdown!=="string"||markdown.length>16000)return false;
  const [a,b]=markdown.trim().split(/\r?\n/,2);
  if(!a?.startsWith("Начало:"))return false;
  const start=instant(a.slice(7)); if(start===null)return false;
  if(!b?.startsWith("Конец:"))return true;
  const end=instant(b.slice(6));return end!==null&&end>=start;
}
export type ScheduleScope={boardId:string;id:string;configId:string;expectedConfigVersion:number};
/** Validate the actual active root composition, frame membership and readable event header against one canonical read set. */
export function admitScheduleEvent(rows:readonly Row[],input:ScheduleScope,proposedBody?:string):"ok"|"stale"|"unavailable"{
  const scoped=rows.filter(r=>r.boardId===input.boardId&&r.payload.graphUid===r.boardId&&r.payload.id===r.id&&
    Number.isSafeInteger(r.version)&&r.version>0&&r.payload.parentId==null&&!Object.hasOwn(r.payload,"sheetParentId"));
  const configs=scoped.filter(r=>ordinary(r)&&typeof md(r.payload.label)==="string"&&
    (md(r.payload.label) as string).trim()==="DIM0 Community Page");
  const configRow=configs[0], note=scoped.find(r=>r.id===input.id);
  if(configs.length!==1||!configRow||configRow.id!==input.configId||!note||note===configRow||!ordinary(note))return "unavailable";
  if(configRow.version!==input.expectedConfigVersion)return "stale";
  const raw=md(configRow.payload.content);
  if(typeof raw!=="string"||raw.length>16000)return "unavailable";
  let cfg:Record<string,unknown>|null;
  try{
    cfg=object(JSON.parse(raw));
    if(!cfg||Object.keys(cfg).length!==3||cfg.template!=="schedule"||typeof cfg.frameId!=="string"||
       typeof cfg.timeZone!=="string"||cfg.timeZone.length>120||!/^([A-Za-z][A-Za-z0-9_+-]*)(\/[A-Za-z0-9_+-]+)*$/.test(cfg.timeZone))return "unavailable";
    new Intl.DateTimeFormat("en",{timeZone:cfg.timeZone});
  }catch{return "unavailable";}
  const frame=scoped.find(r=>r.id===cfg!.frameId&&style(r)==="slide");
  const f=frame&&bounds(frame), n=bounds(note);
  if(!f||!n||!scheduleTime(proposedBody??md(note.payload.content)))return "unavailable";
  const cx=n.x+n.w/2,cy=n.y+n.h/2;
  return cx>=f.x&&cx<f.x+f.w&&cy>=f.y&&cy<f.y+f.h?"ok":"unavailable";
}
