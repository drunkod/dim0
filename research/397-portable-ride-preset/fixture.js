import {register,session} from 'dim0-auth';
import {loadJazzCanvas} from 'dim0-canvas';
import {publish,readPreset,bind} from './preset.mjs';
const main=document.querySelector('main'), button=document.querySelector('#reg');
button.onclick=async()=>{try{await register();button.textContent='Registered'}catch(e){button.textContent='Registration failed'}};
const qs=new URL(location.href).searchParams;
if(qs.has('board'))(async()=>{
  const {accountId:account}=await session(), target={account,board:qs.get('board'),selected:qs.get('selected')};
  button.remove();
  // Local account+target key; never put the binding inside the exported preset.
  const key='qa397:'+JSON.stringify([account,target.board,target.selected]);
  const input=document.querySelector('#template');
  const apply=async raw=>{
    main.replaceChildren(); delete main.dataset.revision;
    try {
      const shown=await bind(raw,target,loadJazzCanvas);
      localStorage.setItem(key,publish(shown.revision));input.value=publish(shown.revision);
      main.dataset.revision=String(shown.revision);main.dataset.density=shown.density;
      main.dataset.view=shown.view;main.dataset.id=shown.id;
      for(const [name,value] of shown.parts){const p=document.createElement('p');p.dataset.part=name;p.textContent=value;main.append(p);}
    }catch{main.replaceChildren('Unavailable');}
  };
  document.querySelector('#import').onclick=()=>apply(input.value);
  const pinned=localStorage.getItem(key);if(pinned) await apply(pinned);
  else if(qs.has('revision'))await apply(publish(Number(qs.get('revision'))));
  document.body.dataset.ready='true';
})().catch(()=>main.replaceChildren('Unavailable'));
