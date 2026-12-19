import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { createElement, useEffect, useRef, useState } from "../webui/node_modules/react";
import { createRoot } from "../webui/node_modules/react-dom/client";
import { useStopCanvasGesture } from "../webui/src/features/board/harness/shared-views/use-stop-canvas-gesture";
import {readJazzAppletState,writeJazzAppletState} from "../webui/src/features/applet/render/jazz-applet-state-client";
import {register} from "../integrations/patchboard/apps/web/src/private-auth-client";
export const FORM='<Widget><div><input placeholder="Draft" /><button>Save</button></div></Widget>';
const btn=document.getElementById("register");btn?.addEventListener("click",()=>register().then(()=>{btn.textContent="Registered"}).catch(e=>{btn.textContent=String(e)}));
const base=new URL(location.href),b=base.searchParams.get("board"),n=base.searchParams.get("note");
async function run(){
 if(!b||!n)return;
 const ent=await fetch("/patchboard-private/api/canvas/entity?"+new URLSearchParams({board_id:b,entity_id:n})).then(x=>x.json());
 if(ent.payload?.content?.markdown!==FORM)throw Error("not the exact known form");
 const st=await readJazzAppletState(b,n), snap=st.value??{}, old=String(snap.saved??"");
 const boards=await fetch("/patchboard-private/api/boards").then(r=>r.json());
 const info=(boards.boards??boards).find(x=>(x.board_id??x.id)===b);
 if(!info)throw Error("board role not found");
 const writable=["owner","editor"].includes(info.role); document.body.dataset.role=info.role;
 const msg=UiSchema.TaggedEnum({Changed:{text:Schema.String},Submit:{},Saved:{text:Schema.String,v:Schema.Number},Failed:{}});
 class Save extends Command.Service<Save>()("qa/ExplicitAppletSave",{args:{text:Schema.String,v:Schema.Number},success:msg}){
  static layer=this.toLayer(Effect.succeed(({text,v})=>Effect.tryPromise(()=>writeJazzAppletState(b,n,v,{...snap,saved:text})).pipe(Effect.match({onSuccess:r=>msg.Saved({text,v:r.version}),onFailure:()=>msg.Failed()}))));
 }
 const Form=Html.component({name:"FixedSavedText",props:Schema.Struct({}),model:Schema.Struct({draft:Schema.String,saved:Schema.String,v:Schema.Number,error:Schema.Boolean}),message:msg}).make({
  init:()=>({draft:old,saved:old,v:st.version,error:false}),
  update:{Changed:($,{text})=>$.evolve({draft:text}),Submit:$=>writable&&$.model.draft.trim()&&$.model.draft!==$.model.saved?$.run(Save.make({text:$.model.draft,v:$.model.v})):$.evolve({}),
  Saved:($,{text,v})=>$.evolve({saved:text,v}),Failed:$=>$.evolve({error:true})},
  view:(h,m)=>h.div(h.input.attr("aria-label","Draft").disabled(!writable).value(m.draft).on("input",({value})=>msg.Changed({text:value})),h.button.disabled(!writable||h.isRunning(Save)).on("click",msg.Submit()).children("Save"),h.p.attr("id","saved").children(m.saved),h.p.attr("id","ver").children(String(m.v)),m.error&&h.p("Save failed"))
 }).pipe(Component.provide(Save.layer));
 function Island(){
  const [selected,setSelected]=useState(false), ref=useRef(null);useStopCanvasGesture(ref,selected);
  useEffect(()=>{BrowserHost.mount(Form,{},ref.current).pipe(Layer.launch,Effect.runFork)},[]);
  return createElement("section",{"aria-label":"Applet card","data-selected":String(selected),onPointerDown:()=>setSelected(true),style:{width:440,padding:12,border:"1px solid"}},
  createElement("div",{},ent.payload.label.markdown),createElement("div",{ref,style:{pointerEvents:selected?"auto":"none"}}));
 }
 createRoot(document.querySelector("#mount")).render(createElement(Island));
}
run().catch(e=>document.getElementById("mount").textContent=String(e));
