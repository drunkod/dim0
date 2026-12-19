import {register,session} from "dim0-auth";
import {subscribeJazzCanvas,patchJazzCanvasMarkdown} from "dim0-canvas";
const root=document.querySelector('main')!, auth=document.querySelector('#register')!;
auth.addEventListener('click',()=>register().then(()=>auth.textContent='Registered').catch(e=>auth.textContent=String(e)));
const qs=new URL(location.href).searchParams,b=qs.get('board'),n=qs.get('note');
async function mount(){
 if(!b||!n)return;const s=await session();if(!s)return; auth.remove();
 let entity,role,view,pref,base,online=false;
 const key='ride-layout:'+JSON.stringify([s.accountId,b]);pref=localStorage.getItem(key)==='route-first'?'route-first':'details-first';
 const initial=()=>role==='viewer'?'Member':'Organizer';
 const el=(tag,text,id='')=>{let e=document.createElement(tag);e.textContent=text;if(id)e.id=id;return e};
 const button=(txt,fn)=>{let e=el('button',txt);e.onclick=fn;return e};
 function show(){
 root.replaceChildren();if(!entity)return; const raw=entity.payload.content.markdown;
 root.dataset.version=String(entity.version);root.dataset.board=b;root.dataset.note=entity.id;root.dataset.role=role;root.dataset.layout=pref;root.dataset.view=view;
 const nav=el('nav','');for(const mode of ['Board',initial()])nav.append(button(mode,()=>{view=mode;base=null;show()}));root.append(nav,el('h1',entity.payload.label.markdown));
 if(view==='Board'){root.append(el('pre',raw,'body'));return;}
 const pattern=/^Meeting \(UTC\): (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\n\nMeet: ([^\r\n]+)\n\nRoute: ([^\r\n]+)$/;
 const match=raw.match(pattern);if(!match){root.append(el('p','Unsupported ride note'));return}
 const d=el('section',match[1]+' · '+match[2],'details'), r=el('section',match[3],'route');root.append(...(pref==='route-first'?[r,d]:[d,r]));
 if(view==='Member'){root.append(button('Toggle layout',()=>{pref=pref==='route-first'?'details-first':'route-first';localStorage.setItem(key,pref);show()}));return;}
 const input=el('input','') as HTMLInputElement;input.id='meeting';input.value=base?.value??match[1];
 input.oninput=()=>{base??={raw,version:entity.version};base.value=input.value};
 root.append(input,button('Save',async()=>{
 if(!online||!base||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(base.value))return;
 const captured=base,id=crypto.randomUUID();
 try{const receipt=await patchJazzCanvasMarkdown(b!,n!,captured.version,id,
 {content_markdown:captured.raw.replace(/^Meeting \(UTC\): [^\n]+/,'Meeting (UTC): '+captured.value)},s!.accountId);
 root.dataset.receipt=receipt.receiptId;base=null;show()}
 catch(err){root.append(el('p',String(err),'error'))}
 }));
 }
 const close=subscribeJazzCanvas(b,snap=>{role=snap.role;entity=snap.entities.find(x=>x.id===n);online=true;view??=initial();show()},()=>{online=false});
 window.addEventListener('pagehide',close,{once:true});
}
mount().catch(e=>root.textContent=String(e));
