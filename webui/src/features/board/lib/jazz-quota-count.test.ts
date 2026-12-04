import {expect,test} from "vitest"
import {outsideJazzQuotaCounts} from "./jazz-quota-count"
import type {JazzCanvasRecord} from "@/features/board/jazz/jazz-canvas-api"
test("counts off-layer paid canonical nodes once; keeps scene and legacy types distinct",()=>{
 const row=(id:string,type:string,parentId:string|null,kind:"node"|"link"="node"):JazzCanvasRecord=>({id,boardId:"board",kind,version:1,updatedBy:"actor",payload:{id,type:"note",style:{type},parentId}})
 const rows=[row("a","applet",null),row("b","applet","folder"),row("c","mini-app","folder"),row("d","code-sandbox","folder"),row("e","applet","folder","link"),{...row("f","rectangle","folder"),payload:{type:"document",parentId:"folder"}}]
 expect(outsideJazzQuotaCounts(rows,null)).toEqual({document:1,applet:1,"mini-app":1,"code-sandbox":1})
 expect(outsideJazzQuotaCounts(rows,"folder")).toEqual({document:0,applet:1,"mini-app":0,"code-sandbox":0})
})
