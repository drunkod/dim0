<Widget data={{"receipts":[]}} state={{pick:"",run:"",step:0,rejected:false,blacklist:[],boundMode:"",history:[]}} derived={{
  chosen:receipts.find(r=>r.id===pick) || {},
  bound:receipts.find(r=>r.id===run) || {},
  canAttach:pick!==run && !blacklist.includes(pick) && receipts.some(r=>r.id===pick && r.verified===true && r.artifacts?.length===5 && (r.mode==="demo" || r.mode==="prepared") && receipts.filter(x=>x.id===r.id || x.mode===r.mode).length===1 && ["impact.json","impact-report.html","impact-details.json","bsl-analysis.json","bsl-analysis.html"].every(n=>r.artifacts.some(a=>a.fileName===n && a.receiptId===r.id))),
  current:receipts.some(r=>r.id===run && r.verified===true && r.artifacts?.length===5 && (r.mode==="demo" || r.mode==="prepared") && receipts.filter(x=>x.id===r.id || x.mode===r.mode).length===1 && ["impact.json","impact-report.html","impact-details.json","bsl-analysis.json","bsl-analysis.html"].every(n=>r.artifacts.some(a=>a.fileName===n && a.receiptId===r.id))),
  different:run!=="" && pick!=="" && run!==pick
}} persist>
  <Card className="p-3">
    <CardHeader><CardTitle>Пульт аналитика · Приём на работу</CardTitle></CardHeader>
    <CardContent>
      <p>Пульт привязывает квитанцию и хранит общее учебное решение. Он не запускает Python. Локальные упражнения не меняют общее решение; запись в 1С и внешняя отправка не выполняются.</p>
      <h3 className="mt-2 font-semibold">Пять отчётов · подтверждённая квитанция</h3>
      <p>{receipts.length ? "Сверьте два HTML-отчёта и три JSON-файла в листе «Подтверждённые прогоны». Затем выберите нужный прогон и подтвердите привязку." : "Ещё нет полных квитанций. В чате доски введите Demo или Prepared и подтвердите запуск. В обоих режимах используется один синтетический пример."}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {receipts[0] && <Button className="h-auto min-h-9 min-w-0 max-w-full whitespace-normal break-all text-left" disabled={run!=="" && !current} aria-pressed={pick===receipts[0].id} variant={pick===receipts[0].id?"default":"outline"} onClick={run && !current ? toast("Сначала зафиксируйте прежний прогон в архиве") : set("pick",receipts[0].id)} title={receipts[0].id}>{receipts[0].label}</Button>}
        {receipts[1] && <Button className="h-auto min-h-9 min-w-0 max-w-full whitespace-normal break-all text-left" disabled={run!=="" && !current} aria-pressed={pick===receipts[1].id} variant={pick===receipts[1].id?"default":"outline"} onClick={run && !current ? toast("Сначала зафиксируйте прежний прогон в архиве") : set("pick",receipts[1].id)} title={receipts[1].id}>{receipts[1].label}</Button>}
      </div>
      <div className="my-2 space-y-1 break-words" role="status">
        {current ? <p title={run}>Текущий прогон: {bound.mode==="demo"?"Demo":"Prepared"} · {run.slice(0,8)} · 5/5 файлов.</p> : run ? <p title={run}>Прежний прогон: {boundMode==="demo"?"Demo":boundMode==="prepared"?"Prepared":"Режим не подтверждён"} · {run.slice(0,8)}.</p> : <p>Привязка не установлена.</p>}
        {pick && pick!==run && <p title={pick}>Выбран для просмотра: {chosen.mode==="demo"?"Demo":chosen.mode==="prepared"?"Prepared":"Режим не подтверждён"} · {pick.slice(0,8)} · {chosen.artifacts?.length || 0}/5 файлов.</p>}
        {current && !rejected && <p>{step===6?"Макет завершён: внешней отправки не было.":"Шаг "+(step+1)+" из шести"}</p>}
      </div>
      {run && !current && <p role="alert" className="my-2 font-semibold">Прежний прогон в архиве. Допуска сейчас нет. Зафиксируйте прежний прогон в истории, затем выберите актуальный.</p>}
      {rejected && <p role="alert" className="my-2 font-semibold">Отклонено. Выпуск заблокирован для этого прогона.</p>}
      {different && <p role="alert" className="my-2 font-semibold">Выбраны разные прогоны. Действия приостановлены. Продолжите с привязанным прогоном или подтвердите замену. Новый прогон начнётся с первого шага; прежнее решение останется в истории.</p>}
      {pick && pick!==run && !canAttach && <p role="alert" className="my-2 font-semibold">{blacklist.includes(pick)?"Выбранный прогон уже отклонён в общем пульте.": "Выбранная квитанция не подтверждена: "+(chosen.artifacts?.length || 0)+"/5 файлов. Нужны пять проверенных файлов одного прогона и один подтверждённый режим."}</p>}
      <div className="my-2 flex flex-wrap gap-2">
        {!run && <Button disabled={!canAttach} onClick={canAttach ? batch(set("run",pick),set("boundMode",chosen.mode),set("step",0),set("rejected",false)) : toast("Выберите новую подтверждённую квитанцию")}>Привязать квитанцию</Button>}
        {run && !current && <Button className="h-auto min-h-9 max-w-full whitespace-normal" onClick={run && !current ? batch(append("history",{id:run,mode:boundMode,step:step,rejected:rejected}),set("run",""),set("pick",""),set("boundMode",""),set("step",0),set("rejected",false)) : toast("Прогон уже не в архиве")}>Зафиксировать архив прежнего прогона</Button>}
        {different && current && <Button variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal" onClick={different ? set("pick",run) : toast("Нет другого выбранного прогона")}>Продолжить с привязанным прогоном</Button>}
        {different && current && <Button className="h-auto min-h-9 max-w-full whitespace-normal" disabled={!canAttach} onClick={different && canAttach ? batch(append("history",{id:run,mode:bound.mode || boundMode,step:step,rejected:rejected}),set("run",pick),set("boundMode",chosen.mode),set("step",0),set("rejected",false)) : toast("Замена сейчас недоступна")}>Заменить прогон и начать заново</Button>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="h-auto min-h-9 max-w-full whitespace-normal" disabled={!current || different || rejected || step!==0} onClick={current && !different && !rejected && step===0 ? set("step",1) : toast("Нужна актуальная привязка и первый шаг")}>1 · Смоделировать выгрузку</Button>
        <Button className="h-auto min-h-9 max-w-full whitespace-normal" disabled={!current || different || rejected || step!==1} onClick={current && !different && !rejected && step===1 ? set("step",2) : toast("Нужна актуальная привязка и выгрузка")}>2 · Передать на проверку</Button>
        <div className="flex flex-wrap gap-2">
          <Button className="h-auto min-h-9 max-w-full whitespace-normal" disabled={!current || different || rejected || step!==2} onClick={current && !different && !rejected && step===2 ? set("step",3) : toast("Нужна актуальная привязка и этап согласования")}>3 · Согласовать</Button>
          <Button className="h-auto min-h-9 max-w-full whitespace-normal" variant="outline" disabled={!current || different || rejected || step!==2} onClick={current && !different && !rejected && step===2 ? batch(set("rejected",true),append("blacklist",run)) : toast("Возврат доступен только на этапе согласования для привязанного прогона")}>Вернуть на доработку</Button>
        </div>
        <Button className="h-auto min-h-9 max-w-full whitespace-normal" disabled={!current || different || rejected || step!==3} onClick={current && !different && !rejected && step===3 ? set("step",4) : toast("Нужна актуальная привязка и согласование")}>4 · Собрать тестовый пакет</Button>
        <Button className="h-auto min-h-9 max-w-full whitespace-normal" disabled={!current || different || rejected || step!==4} onClick={current && !different && !rejected && step===4 ? set("step",5) : toast("Нужна актуальная привязка и пакет")}>5 · Смоделировать проверку печати</Button>
        <Button className="h-auto min-h-9 max-w-full whitespace-normal" disabled={!current || different || rejected || step!==5} onClick={current && !different && !rejected && step===5 ? set("step",6) : toast("Нужна актуальная привязка и проверка печати")}>6 · Смоделировать передачу</Button>
      </div>
      {history.length>0 && <div className="mt-3"><h3 className="font-semibold">История прежних привязок</h3><ul>{history.map((entry,i)=><li key={i} title={entry.id}>{entry.mode==="demo"?"Demo":entry.mode==="prepared"?"Prepared":"Режим не подтверждён"} · {entry.id.slice(0,8)} · {entry.rejected?"Отклонён":entry.step===6?"Учебная передача завершена":entry.step>=3?"Согласован · пройдено "+entry.step+"/6":"Без решения · пройдено "+entry.step+"/6"}</li>)}</ul></div>}
      {blacklist.length>0 && <p className="mt-2 break-all">Отклонены в общем пульте: {blacklist.join(", ")}. Локальные упражнения не отменяют отказ.</p>}
    </CardContent>
  </Card>
</Widget>
