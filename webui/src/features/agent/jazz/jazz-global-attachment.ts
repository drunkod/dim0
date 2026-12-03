import { listJazzDirectory } from "@/features/board/jazz/jazz-board-directory"
import { describeJazzBoard, listJazzCanvasEntityPage } from "@/features/board/jazz/jazz-canvas-api"

const BOARD_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TEXT_TYPES=new Set(["rectangle","text","sheet","ellipse","diamond","soft-diamond","tag","layered-circle","layered-rectangle","thought-cloud","capsule","layered-diamond","slide","folder"])
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{}
const string=(value:unknown)=>typeof value==="string"?value:""
export const validGlobalBoardId=(value:string)=>BOARD_ID.test(value)

/** Account directory is authoritative, never use the previous board store or a cache. */
export async function listGlobalAttachmentBoards(verify:()=>Promise<void>){
  await verify()
  const boards=await listJazzDirectory()
  await verify()
  return boards.filter(board=>validGlobalBoardId(board.board_id)&&typeof board.title==="string")
}

/** Bounded, read-only snapshot of explicit board data. Executable source/assets are not attached.
 * Each note is labeled with its exact ID/version. More rows or clipped fields are disclosed. */
export async function loadGlobalAttachment(boardId:string,verify:()=>Promise<void>):Promise<string>{
  if(!validGlobalBoardId(boardId))throw Error("Board attachment unavailable")
  const boards=await listGlobalAttachmentBoards(verify)
  if(!boards.some(board=>board.board_id===boardId))throw Error("Board attachment unavailable")
  const board=await describeJazzBoard(boardId)
  await verify()
  const page=await listJazzCanvasEntityPage(boardId,{projection:"full",kind:"node",limit:12})
  await verify()
  if(page.board_id!==boardId||!("projection" in page)||page.projection!=="full")throw Error("Board attachment unavailable")
  const notes:{id:string;version:number;type:string;title:string;markdown:string}[]=[]
  let truncated=page.has_more||page.truncated||board.title.length>256
  let chars=0
  for(const entry of page.entities){
    if(!("payload" in entry)||entry.boardId!==boardId||entry.kind!=="node")throw Error("Board attachment unavailable")
    const row=entry
    const type=string(object(row.payload.style).type)
    if(!TEXT_TYPES.has(type)){truncated=true;continue}
    const title=string(object(row.payload.label).markdown)
    const markdown=string(object(row.payload.content).markdown)
    const next={id:row.id,version:row.version,type,title:title.slice(0,256),markdown:markdown.slice(0,1800)}
    if(next.title!==title||next.markdown!==markdown)truncated=true
    const encoded=JSON.stringify(next)
    if(chars+encoded.length>11000){truncated=true;break}
    chars+=encoded.length;notes.push(next)
  }
  return JSON.stringify({board_id:boardId,title:board.title.slice(0,256),notes,truncated,projection:"bounded_read_only_text"}).replace(/</g,"\\u003c").replace(/>/g,"\\u003e")
}
