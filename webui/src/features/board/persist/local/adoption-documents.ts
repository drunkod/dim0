import type { Txn } from "./engine"
import type { DocumentRecord, ChunkRecord } from "./idb"

export type AdoptionDocument = { id: string; title: string; pages: 1; chunks: { index: number; text: string }[] }

/** Local ingestion keeps exact retrieval chunks, not the original Markdown.
 * Preserve their stable indexes and text rather than joining and re-chunking.
 * Caller must read both stores in the same transaction as the canvas capture. */
export async function readAdoptionDocuments(tx: Txn, boardId: string): Promise<AdoptionDocument[]> {
  const range={lower:boardId,upper:boardId}
  const docs=await tx.list<DocumentRecord>("documents",{index:"by-board",range})
  const chunks=await tx.list<ChunkRecord>("chunks",{index:"by-board",range})
  const ids=new Set<string>(),titles=new Set<string>(),chunkIds=new Set<string>()
  if(docs.length>500||chunks.length>10000)throw new Error("Too many local documents or chunks to sync")
  const result=docs.sort((a,b)=>a.id.localeCompare(b.id)).map(doc=>{
    if(doc.boardId!==boardId||typeof doc.id!=="string"||!doc.id||ids.has(doc.id)||
       typeof doc.title!=="string"||doc.title!==doc.title.trim()||doc.title.length>2000||
       !/\.(md|markdown|txt)$/i.test(doc.title)||titles.has(doc.title)||doc.pages!==1)
      throw new Error("Only single-page text or Markdown documents can be synced; your board is still local")
    ids.add(doc.id);titles.add(doc.title)
    const parts=chunks.filter(c=>c.docId===doc.id).sort((a,b)=>a.index-b.index)
    if(!parts.length||parts.length>300)throw new Error("Invalid local document chunk count")
    return {id:doc.id,title:doc.title,pages:1 as const,chunks:parts.map((c,index)=>{
      if(c.boardId!==boardId||c.index!==index||c.chunkId!==doc.id+"#"+index||chunkIds.has(c.chunkId)||
        typeof c.text!=="string"||!c.text.trim()||c.text.length>1352)throw new Error("Invalid local document chunk")
      chunkIds.add(c.chunkId)
      return {index,text:c.text}
    })}
  })
  if(chunkIds.size!==chunks.length)throw new Error("Local board contains orphaned document chunks")
  return result
}
