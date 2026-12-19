import {useEffect,useMemo,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {CanvasProvider,Canvas} from '@canvas-harness/react'
import {createCanvasStore} from '@canvas-harness/core'
import {StyleSidebar} from '@/features/board/harness/chrome/style-panel/sidebar'
import {noteToNode} from '@/features/board/harness/convert/note-to-node'
import {subscribeJazzCanvas,splitJazzCanvasEntities} from '@/features/board/jazz/jazz-canvas-api'
import type {JazzCanvasSnapshot} from '@/features/board/jazz/jazz-canvas-api'
import type {Note} from '@/features/board/types/note'
import {register,session} from 'dim0-auth'
import {Scope} from './ride'

function Board({board,account}:{board:string,account:string}){
 const store=useMemo(()=>createCanvasStore({}),[])
 const [snapshot,setSnapshot]=useState<JazzCanvasSnapshot|null>(null)
 useEffect(()=>subscribeJazzCanvas(board,s=>{
  if(s.board_id!==board)throw Error('scope mismatch')
  const {notes}=splitJazzCanvasEntities(s);const active=new Set(notes.map(note=>String(note.id)))
  store.batch(()=>{
   for(const node of store.getAllNodes())if(!active.has(String(node.id)))store.removeNode(node.id)
   for(const n of notes){const node=noteToNode(n as unknown as Note);if(store.getNode(node.id))store.updateNode(node.id,node);else store.addNode(node)}
  });setSnapshot(s)
 },()=>setSnapshot(null)),[board,store])
 const maps=useMemo(()=>new Map(snapshot?.entities.map(r=>[r.id,r])??[]),[snapshot])
 if(!snapshot?.role)return <p>Loading</p>
 return <Scope.Provider value={{board,account,role:snapshot.role,records:maps}}><CanvasProvider store={store}><section data-ready="yes" style={{width:700,height:350,position:'relative'}}><Canvas tool="select"/></section><StyleSidebar/></CanvasProvider></Scope.Provider>
}
const button=document.querySelector<HTMLButtonElement>('#register')!
button.onclick=()=>register().then(()=>{button.textContent='Registered'}).catch(e=>{button.textContent=String(e)})
const board=new URL(location.href).searchParams.get('board')
if(board)session().then(identity=>{if(!identity)return;button.remove();createRoot(document.querySelector('main')!).render(<Board board={board} account={identity.accountId}/>)})
