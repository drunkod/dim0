/* A single guarded state machine for all twelve projections. No source data is
   uploaded. A failed Mac bridge never falls back to a simulated successful run. */
(() => {
  'use strict';
  const root = document.querySelector('#app');
  const variants = window.VLAD_VARIANTS;
  const query = new URLSearchParams(location.search);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels = { demo:'Демо', prepared:'Подготовленные XML/BSL' };
  const phases = [
    ['Выгрузка','Смоделировать выгрузку','Создайте запрос на выгрузку для сценария приёма на работу.','Запрос на выгрузку'],
    ['Разбор заявки','Передать на проверку','Свяжите отчёты с заявкой на изменение подписанта.','Карточка изменения'],
    ['Согласование','Согласовать','Сверьте отчёты с требованиями к подписанту и печатной форме.','Согласовано'],
    ['Сборка','Собрать пакет','Соберите макет пакета для тестовой базы.','Пакет изменения'],
    ['Проверка печати','Проверить печать','Смоделируйте проверку печатной формы в тестовой 1С.','Протокол проверки'],
    ['Передача','Смоделировать передачу','Закройте сценарий без внешней отправки заказчику.','Макет передачи']
  ];
  const injected = window.VLAD_ADAPTER;
  const live = Boolean(injected) || query.get('live') === '1';
  const readOnly = injected?.readOnly === true || query.get('viewer') === '1';
  const namespace = 'dim0-analyst-v1:' + (live ? 'live' : 'preview') + ':' + (injected?.scope || 'synthetic');
  const isMode = m => Object.hasOwn(labels, m);
  const valid = (r,m) => r && r.mode === m && typeof r.id === 'string' && r.id.trim()
    && Array.isArray(r.files) && r.files.length === 5 && new Set(r.files.map(f=>f?.name)).size === 5
    && r.files.every(f=>f && typeof f.name === 'string' && f.name.trim() && typeof f.content === 'string' && f.content.length);
  const own = (map, key) => Object.hasOwn(map,key) ? map[key] : null;
  const eq = (a,b) => a && b && a.id === b.id && a.mode === b.mode
    && a.files.length === b.files.length && a.files.every((f,i)=>f.name === b.files[i].name && f.content === b.files[i].content);
  const start = () => ({mode:'demo', receipts:{}, attached:{}, runs:{}});
  function read() {
    try {
      const o = JSON.parse(localStorage.getItem(namespace));
      if (o && isMode(o.mode) && o.attached && o.runs && o.receipts) return o;
    } catch { /* use memory in a restricted embed */ }
    return start();
  }
  let state = read(), mode = state.mode, candidate = null, busy = false, fault = '', note = '', ephemeral = false;
  let view = variants.find(v=>v.id===query.get('view')) || variants[0];
  let fileIndex = 0, selected = null, filter = 'all';
  const key = r => r.mode + ':' + r.id;
  const attached = () => state.attached[mode] && own(state.runs,mode + ':' + state.attached[mode]);
  const status = (i,w) => !w ? 'waiting' : w.rejected && i >= w.events.length ? 'blocked' :
    i < w.events.length ? 'done' : i === w.events.length ? 'current' : 'waiting';
  const textStatus = { done:'Готово', current:'Сейчас', blocked:'Заблокировано', waiting:'Ожидает' };
  function save() {
    if (readOnly) return;
    state.mode = mode;
    try { localStorage.setItem(namespace,JSON.stringify(state)); ephemeral = false; }
    catch { ephemeral = true; }
  }
  async function http(path,opts) {
    const res = await fetch(path,{cache:'no-store',...opts});
    if (!res.ok) throw new Error('Сервис анализа: HTTP ' + res.status + '. Проверьте локальный запуск.');
    return res.json();
  }
  function preview(m) {
    const id = 'UX-' + m + '-' + Date.now().toString(36);
    const scope = m === 'demo' ? 'Пример заявки' : 'Пример подготовленной выгрузки';
    const sample = 'Иллюстрация · не результат запуска Python';
    return {id,mode:m,summary:scope+' · Подписант в печатной форме. Учебные данные.',
      files:[
        ['impact.json',JSON.stringify({sample,scope,request:'Подписант'},null,2)],
        ['impact-report.html','<p>'+sample+'</p><p>'+scope+' · Печатная форма</p>'],
        ['impact-details.json',JSON.stringify({sample,subject:'Приём на работу',check:'Подписант в печатной форме'},null,2)],
        ['bsl-analysis.json',JSON.stringify({sample,kind:'Лексический разбор BSL'},null,2)],
        ['bsl-analysis.html',sample+'\nПример идентификатора: Подписант']
      ].map(([name,content],i)=>({name,content,producer:i<3?'Влияние':'BSL'}))};
  }
  const api = injected || (live ? {
    run:m=>http('/api/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:m})}),
    discover:m=>http('/api/receipt?mode='+m)
  } : {
    run:m=>preview(m), discover:m=>state.receipts[m] || null
  });
  async function discover() {
    const found = api.discover ? await api.discover(mode) : state.receipts[mode];
    candidate = found || null;
    if (found && !valid(found,mode)) throw new Error('Квитанция не подходит: проверьте режим и пять непустых отчётов.');
    if (found && attached()?.receipt.id === found.id && !eq(attached().receipt,found))
      throw new Error('Содержимое изменилось при том же номере прогона. Создайте новый прогон.');
  }
  async function run() {
    const r = await api.run(mode);
    if (!valid(r,mode)) throw new Error('Не получены пять отчётов для выбранного режима. Прогон не привязан.');
    candidate = r;
    if (!live || !api.discover) state.receipts[mode] = r;
    save();
    note = 'Новый прогон готов. Для смены привязки нажмите «Привязать».';
  }
  async function attach() {
    const r = candidate;
    if (!valid(r,mode)) throw new Error('Нет подходящего прогона.');
    if (api.discover) {
      await discover();
      if (!eq(r,candidate)) throw new Error('Появилась другая квитанция. Сверьте номер ещё раз.');
    }
    const cached = own(state.runs,key(r));
    if (cached && !eq(cached.receipt,r)) throw new Error('Повторный номер с другими материалами. Привязка отклонена.');
    if (api.attach && !eq(await api.attach(r),r)) throw new Error('Стенд не подтвердил привязку.');
    state.attached[mode] = r.id;
    state.runs[key(r)] ??= {receipt:r,events:[],rejected:false,attachedAt:Date.now()};
    fileIndex = 0; selected = null; filter = 'all';
    save(); note = 'Прогон привязан. Отчёты и решение относятся только к нему.';
  }
  function advance(reject) {
    const w=attached();
    if (!w || !valid(w.receipt,mode) || w.rejected || w.events.length>=6 || (reject && w.events.length!==2)) return;
    const i=w.events.length, previous = w.events[i-1]?.output ?? w.receipt.id;
    if (reject) {
      w.rejected=true; w.rejectedAt=Date.now(); note='Отклонено. Выпуск заблокирован для этого прогона.';
    } else {
      const output=phases[i][3]+' · '+w.receipt.id+' / '+(i+1);
      w.events.push({i,at:Date.now(),input:previous,output});
      note = i===5 ? 'Макет завершён. Внешней отправки не было.' : 'Готово: '+phases[i][3]+'.';
    }
    selected=null; filter='all'; save();
  }
  const disabled = b=>b?' disabled':'';
  const action = (id,title,cls='secondary',blocked=false)=>`<button type="button" class="${cls}" data-action="${id}"${disabled(blocked || busy)}>${escape(title)}</button>`;
  const stamp = t=>new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const badge = (cls,title)=>`<span class="badge ${cls}">${escape(title)}</span>`;
  const number = i=>String(i+1).padStart(2,'0');
  function step(w,i,cls='step') {
    const s=status(i,w), inspected=selected ?? Math.min(w?.events.length??0,5);
    return `<button type="button" class="${cls} is-${s}${inspected===i?' is-selected':''}" data-step="${i}" aria-pressed="${inspected===i}"${s==='current'?' aria-current="step"':''}><span class="num">${s==='done'?'✓':number(i)}</span><strong>${phases[i][0]}</strong><small>${i===2 && w?.rejected?'Отклонено':textStatus[s]}</small></button>`;
  }

  function graph(w) {
    const names=['Заявка','Вход XML/BSL','Python','Анализ','Лексика','Квитанция',...phases.map(p=>p[0])];
    const xy=[[70,28],[226,28],[382,28],[538,28],[538,96],[382,96],[226,96],[70,96],[70,164],[226,164],[382,164],[538,164]];
    const edges=[[0,1],[1,2],[2,3],[2,4],[3,5],[4,5],[5,6],[6,7],[7,8],[8,9],[9,10],[10,11]];
    return `<svg aria-label="Схема пульта: 12 узлов и 12 связей. Отчёты и лексика сходятся в квитанции." role="img" viewBox="0 0 608 196" width="100%"><defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path fill="#576e71" d="M0 0 6 3 0 6Z"/></marker></defs>${edges.map(([a,b])=>{
      const [x,y]=xy[a],[u,v]=xy[b], dx=Math.sign(u-x),dy=Math.sign(v-y);
      return `<path data-edge="${a}-${b}" d="M${x} ${y} L${u-67*dx} ${v-(dx?29:19)*dy}" stroke="#576e71" stroke-width="1.5" marker-end="url(#arrow)" ${b>=6?'stroke-dasharray="4 2"':''}/>`;
    }).join('')}${xy.map(([x,y],i)=>`<g data-node="${i}" transform="translate(${x},${y})"><rect rx="7" x="-60" y="-16" width="120" height="32" fill="${i<6?'#edf8f7':status(i-6,w)==='blocked'?'#ffebeb':'#fff2d5'}" stroke="${i<6?'#44968b':'#9a7434'}"/><text text-anchor="middle" fill="#172f36" y="5" font-size="12">${names[i]}</text></g>`).join('')}</svg>`;
  }
  function queue(w,i,r) {
    const layout=view.layout, p=phases[i];
    if(layout==='desk') {
      const shown=phases.map((_,j)=>j).filter(j=>filter==='all'||filter===status(j,w));
      return `<h2>Задачи</h2><div class="filters actions">${[['all','Все'],['current','Сейчас'],['done','Готово']].map(([value,label])=>`<button data-filter="${value}" aria-pressed="${filter===value}">${label}</button>`).join('')}</div><div class="tasks">${shown.map(j=>step(w,j,'task')).join('') || '<p>Здесь пока нет задач.</p>'}</div>`;
    }
    if(layout==='kanban') return `<h2>Заявка · Приём на работу</h2><div class="lanes" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(158px,100%),1fr));gap:10px">${[['waiting','Ожидают'],[w?.rejected?'blocked':'current',w?.rejected?'Закрыты':'В работе'],['done','Готово']].map(([s,t])=>`<div><h3>${t}</h3>${phases.map((_,j)=>s===status(j,w)?step(w,j,'task'):'').join('')||'<small>Пока пусто</small>'}</div>`).join('')}</div>`;
    if(layout==='register') {
      const rows=Object.values(state.runs).sort((a,b)=>b.attachedAt-a.attachedAt);
      return `<h2>Привязанные прогоны</h2><table><thead><tr><th>Источник</th><th>Прогон</th><th>Решение</th></tr></thead><tbody>${rows.map(a=>`<tr><td>${labels[a.receipt.mode]}</td><td>${escape(a.receipt.id)}</td><td>${a.rejected?'Отклонено':a.events.length===6?'Завершён':a.events.length+'/6'}</td></tr>`).join('') || '<tr><td colspan="3">Ещё нет привязанных прогонов.</td></tr>'}</tbody></table>`;
    }
    if(layout==='review') return `<h2>Критерии проверки</h2><table><tbody><tr><th>Комплект отчётов</th><td>${r?'3 + 2':'Не привязан'}</td></tr><tr><th>Подписант в форме</th><td>Ручная проверка</td></tr><tr><th>Печать в 1С</th><td>Только макет</td></tr></tbody></table>`;
    if(layout==='binder') return `<h2>Содержание</h2><p>01–03 · Влияние</p><p>04–05 · Лексика BSL</p><p>Приложение · Решение</p><small>${r?'Выбран файл '+number(fileIndex):'Нужен прогон'}</small>`;
    if(layout==='brief') return `<h2>Заключение</h2><p>${w?.rejected?'Вернуть на доработку':w?.events.length>2?'Согласовано в макете':'Решение не принято'}</p><small>Статический анализ не подтверждает поведение печатной формы в 1С.</small>`;
    if(layout==='wizard') return `<h2>Что потребуется?</h2><p>${r?p[2]:'Демо не требует подготовки. Второй режим использует заранее подготовленный синтетический комплект XML и BSL.'}</p>`;
    return `<h2>${layout==='tiles'?'Текущая операция':layout==='focus'?'Заметка к шагу':'Связи этапа'} · ${number(i)}</h2><strong>${p[0]}</strong><p>${p[2]}</p><small>Вход</small><p>${escape(i?w?.events[i-1]?.output||'Ждём предыдущий этап':r?.id||'Ждём привязки')}</p><small>Результат</small><p>${escape(w?.events[i]?.output || (w?.rejected&&i>=2?'Выпуск заблокирован':'Ещё не сформирован'))}</p>`;
  }
  function render() {
    const w=attached(), r=w?.receipt, n=w?.events.length||0, i=selected??Math.min(5,n), ready=valid(candidate,mode);
    const rejected=Boolean(w?.rejected), done=n===6, next=phases[n];
    const same=eq(r,candidate), file=r?.files[fileIndex];
    const label=readOnly?'Только просмотр':busy?'Проверяем…':rejected?'Выпуск заблокирован':done?'Макет завершён':w?'Этап '+(n+1)+' из 6':ready?'Привяжите прогон':live?'Запустите анализ':'Откройте пример';
    const blocked=busy||readOnly;
    const previous=document.activeElement, focus=['view-id','mode','action','step','file','filter'].find(k=>previous?.hasAttribute('data-'+k));
    const details=root.querySelector('.history details')?.open;
    Object.assign(root.dataset,{view:view.id,layout:view.layout,progress:n,rejected,attached:!!w,mode,live});
    root.style.setProperty('--accent', view.accent);
    root.innerHTML=`
      <header class="toolbar"><strong class="brand">DIM0 / 1С</strong><span class="status">${live?'Локальный Python · синтетические данные':'Учебный пример · без запуска Python'}</span><select class="view-select" aria-label="Выбрать вид">${variants.map(v=>`<option value="${v.id}" ${v===view?'selected':''}>${v.id} · ${escape(v.name)}</option>`).join('')}</select></header>
      <nav class="gallery" aria-label="Виды пульта">${variants.map(v=>`<button class="view" data-view-id="${v.id}" aria-pressed="${v===view}"><span class="num">${v.id}</span><strong>${escape(v.name)}</strong><small>${escape(v.tag)}</small></button>`).join('')}</nav>
      <div class="workspace">
      <section class="intro"><div class="eyebrow">Приём на работу · Подписант · Печатная форма</div><h1>${escape(view.name)}</h1><p>${escape(view.subtitle)}</p>${badge(rejected?'warn':'real',label)}</section>
      <section class="source"><h2>${live?'Статический анализ':'Учебный прогон'}</h2><div class="modes">${Object.entries(labels).map(([m,t])=>`<button data-mode="${m}" aria-pressed="${m===mode}"${disabled(busy)}>${t}</button>`).join('')}</div>
      <div class="receipt">${r?`<p>Привязан: <strong data-receipt>${escape(r.id)}</strong></p>`:''}${ready&&!same?`<p>Новый прогон · 5 отчётов<br><strong data-candidate>${escape(candidate.id)}</strong></p>`:!r?'<p>Прогон пока не привязан.</p>':''}</div>
      <div class="actions">${action('run',live?'Запустить Python':'Открыть пример',ready&&!same?'secondary':'primary',readOnly)}${action('attach',same?'Привязан':'Привязать','primary',!ready || same || readOnly)}${live?action('refresh','Обновить'):''}</div>
      ${fault?`<p role="alert">${escape(fault)}</p>`:note?`<p class="hint">${escape(note)}</p>`:''}${ephemeral?'<p role="alert">Сохранение недоступно: прогресс только до закрытия страницы.</p>':''}</section>
      <section class="route"><div class="section-head"><h2>Маршрут · ${n}/6</h2>${badge('mock','Макет · без записи в 1С')}</div>
      ${view.layout==='graph'?graph(w):''}<ol class="steps">${phases.map((_,j)=>`<li>${step(w,j)}</li>`).join('')}</ol>
      ${rejected?'<p class="reject-path">↳ Отклонено на согласовании. Выпуск заблокирован.</p>':view.layout==='route'?'<small>На согласовании можно вернуть заявку на доработку. Выпуск остановится.</small>':''}</section>
      <aside class="queue">${queue(w,i,r)}</aside>
      <section class="evidence"><div class="section-head"><h2>Материалы · ${r?'5':'0'}/5</h2>${badge(live?'real':'mock',live?'Python + BSL':'Пример')}</div>
      <p class="summary">${escape(r?.summary|| (r?'Код 1С не исполнялся.':'Привяжите прогон, чтобы открыть три отчёта о влиянии и два отчёта BSL.'))}</p>
      <div class="files file-list">${r?r.files.map((f,j)=>`<button class="file" data-file="${j}" aria-pressed="${j===fileIndex}"><strong>${escape(f.name)}</strong> <small>${escape(f.producer)}</small></button>`).join(''):''}</div>
      ${file?`<div class="preview"><h3>${escape(file.name)}</h3><pre tabindex="0">${escape(file.content.slice(0,6000))}</pre>${file.content.length>6000?'<small>Показано начало файла.</small>':''}${action('download','Скачать файл')}</div>`:''}</section>
      <section class="decision"><div class="section-head">${badge('mock','Макет · решение')}<small>${n}/6</small></div><h2>${!w?'Начало работы':rejected?'Выпуск заблокирован':done?'Передача смоделирована':next[0]}</h2><p>${!w?ready?'Сверьте номер и привяжите прогон.':'Выберите режим и получите пять отчётов.':rejected?'Заявка отклонена. Для нового решения нужен другой прогон.':done?'Данные не отправлялись заказчику.':next[2]}</p>
      <div class="actions">${!done?action('advance',next[1],'primary',!w||rejected||blocked):''}${n===2&&!rejected?action('reject','Вернуть на доработку','danger',readOnly):''}${done||rejected?action('reset','Новый прогон','secondary',readOnly):''}</div></section>
      <section class="history"><details ${view.layout==='timeline'||details?'open':''}><summary>История прогона · ${w?n+1+Number(rejected):0}</summary><ol>${w?`<li>${stamp(w.attachedAt)} · Привязан ${escape(r.id)}</li>${w.events.map(e=>`<li>${stamp(e.at)} · ${escape(e.output)}</li>`).join('')}${rejected?`<li>${stamp(w.rejectedAt)} · Отклонено</li>`:''}`:'<li>Событий пока нет.</li>'}</ol></details></section>
      </div>`;
    if(focus) {
      const dest=root.querySelector(`[data-${focus}="${previous.getAttribute('data-'+focus)}"]`);
      if(dest&&!dest.disabled) dest.focus({preventScroll:true});
    } else if(previous?.classList.contains('view-select')) root.querySelector('.view-select').focus({preventScroll:true});
    document.querySelector('#announce').textContent=fault||note||label;
  }

  function changeView(id) {
    const next=variants.find(v=>v.id===id);
    if (!next) return;
    view=next;
    const url=new URL(location.href); url.searchParams.set('view',id);
    try { history.replaceState(null,'',url); } catch { /* embedded sandbox */ }
    render();
  }
  async function perform(task) {
    if (busy) return;
    fault=''; note=''; busy=true;
    render();
    try { await task(); }
    catch (e) { fault=e.message||'Ошибка. Повторите проверку.'; }
    finally { busy=false; render(); }
  }
  function download() {
    const f=attached()?.receipt.files[fileIndex]; if (!f) return;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([f.content],{type:'application/octet-stream'}));
    a.download=f.name.replace(/[^A-Za-z0-9._-]/g,'_');
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  root.addEventListener('change',e=>{
    if (e.target.matches('.view-select')) changeView(e.target.value);
  });
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if (!b || b.disabled) return;
    const d=b.dataset;
    if (d.viewId) return changeView(d.viewId);
    if (d.file!==undefined) { fileIndex=Number(d.file); return render(); }
    if (d.step!==undefined) { selected=Number(d.step); return render(); }
    if (d.filter) {filter=d.filter; return render();}
    if (d.action==='download') return download();
    if (busy) return;
    if (isMode(d.mode)) {
      if (mode===d.mode) return;
      mode=d.mode; selected=null; fileIndex=0; filter='all'; candidate=null;
      return perform(discover);
    }
    if (d.action==='refresh') return perform(discover);
    if (readOnly) return;
    if (d.action==='run' || d.action==='reset') return perform(run);
    if (d.action==='attach') return perform(attach);
    if (d.action==='advance' || d.action==='reject') {
      fault=''; advance(d.action==='reject'); render();
    }
  });
  window.addEventListener('storage',e=>{
    if (busy||e.key!==namespace) return;
    state=read(); selected=null; fileIndex=0;
    perform(discover);
  });
  perform(discover);
})();

