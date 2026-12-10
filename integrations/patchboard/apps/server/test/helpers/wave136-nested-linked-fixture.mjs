import {randomUUID as uid} from "node:crypto";
import {app} from "@patchboard/jazz-schema";
export const fixture=()=>{
  const boardId=uid(),actorId=uid(),outer=uid().replace(/-/g,""),folder=uid().replace(/-/g,""),root=uid().replace(/-/g,""),middle=uid().replace(/-/g,""),leaf=uid().replace(/-/g,""),third=uid().replace(/-/g,""),secondLink=uid().replace(/-/g,"");
  const payload=(id,patch)=>({id,graphUid:boardId,type:"note",version:7,style:{type:"sheet",groupIds:[]},label:{markdown:id,color:"#abcdef"},
    content:{markdown:"Original body",language:"plain"},properties:{nodePosition:{type:"position",position:{x:1,y:2}}},...patch});
  const anchor=(x,y)=>({type:"position",position:{x,y},isLocalOffset:true});
  const entities=[
    {kind:"node",payload:payload(leaf,{parentId:folder})},
    {kind:"node",payload:payload(root,{parentId:folder,content:{markdown:"Untouched note",language:"plain"}})},
    {kind:"link",payload:{id:middle,graphUid:boardId,type:"link",version:7,source:root,target:leaf,parentId:folder,label:{markdown:"Connector"},style:{groupIds:[],strokeColor:"#abcdef"},properties:{startPoint:anchor(100,40),endPoint:anchor(0,40),edgeControlPoint:{type:"position"}},createdAt:"2026-01-01T00:00:00.000Z"}},
    {kind:"node",payload:payload(third,{parentId:folder,content:{markdown:"Third unchanged note",language:"plain"}})},
    {kind:"link",payload:{id:secondLink,graphUid:boardId,type:"link",version:7,source:leaf,target:third,parentId:folder,label:{markdown:"Second connector"},style:{groupIds:[],strokeColor:"#123456"},properties:{startPoint:anchor(100,40),endPoint:anchor(0,40),edgeControlPoint:{type:"position"}},createdAt:"2026-01-02T00:00:00.000Z"}},
    {kind:"node",payload:payload(folder,{parentId:outer,style:{type:"folder",groupIds:[]},label:{markdown:"Original folder",color:"#abcdef"}})},
    {kind:"node",payload:payload(outer,{style:{type:"folder",groupIds:[]},label:{markdown:"Outer folder",color:"#abcdef"}})},
  ];
  const initial={boardId,actorId,title:"Nested folder with three notes and two immutable connectors",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}));
  const change=(id,patch)=>entities.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
  const desired=change(leaf,{content:{markdown:"Saved while held",language:"plain"}});
  return {boardId,actorId,outer,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command:{initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"tail",entities:desired}};
};
export const inventory=async(db,boardId)=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
