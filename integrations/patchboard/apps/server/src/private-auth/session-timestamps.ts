import type {DatabaseSync} from "node:sqlite";
/** Better Auth 1.7.1 SQLite stores canonical UTC ISO strings; the
 * pre-existing isolated adapter fixtures use integer epoch milliseconds. */
function epochMs(value:unknown):number|null{
  if(typeof value==="number")return Number.isSafeInteger(value)&&value>=0?value:null;
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))return null;
  const parsed=Date.parse(value);
  return Number.isSafeInteger(parsed)&&parsed>=0&&new Date(parsed).toISOString()===value?parsed:null;
}
export function readBoundSession(db:DatabaseSync,id:string,subjectId:string,now:number){
  const row=db.prepare("SELECT userId,createdAt,expiresAt FROM session WHERE id=?").get(id) as {userId:string;createdAt:unknown;expiresAt:unknown}|undefined;
  if(!row||row.userId!==subjectId)return null;
  const createdAt=epochMs(row.createdAt),expiresAt=epochMs(row.expiresAt);
  return createdAt!==null&&expiresAt!==null&&createdAt<=now&&expiresAt>now&&createdAt<expiresAt?{userId:row.userId,createdAt,expiresAt}:null;
}
