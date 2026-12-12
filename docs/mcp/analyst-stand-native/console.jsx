<Widget data={{"receipts":[]}} state={{pick:"",run:"",step:0,rejected:false,blacklist:[]}} derived={{ canAttach:pick!==run && !blacklist.includes(pick) && receipts.some(r=>r.id===pick && r.verified===true && r.artifacts?.length===5), current:receipts.some(r=>r.id===run && r.verified===true && r.artifacts?.length===5) }} persist>
  <Card className="p-5">
    <CardHeader><CardTitle>Пульт аналитика · Приём на работу</CardTitle></CardHeader>
    <CardContent>
      <p>Реально: Python анализирует XML и BSL в двух штатных режимах. Действия ниже — макет без записи в 1С.</p>
      <h3 className="mt-4 font-semibold">Пять отчётов · подтверждённая квитанция</h3>
      <p>{receipts.length ? "Выберите и подтвердите привязку прогона." : "Ещё нет полных квитанций. В чате доски введите Demo или Prepared и подтвердите запуск."}</p>
      <div className="flex flex-wrap gap-2">
        {receipts[0] && <Button variant={pick===receipts[0].id?"default":"outline"} onClick={set("pick",receipts[0].id)}>{receipts[0].label}</Button>}
        {receipts[1] && <Button variant={pick===receipts[1].id?"default":"outline"} onClick={set("pick",receipts[1].id)}>{receipts[1].label}</Button>}
      </div>
      <Button className="my-2" disabled={!canAttach} onClick={canAttach ? batch(set("run",pick),set("step",0),set("rejected",false)) : toast("Выберите новую подтверждённую квитанцию")}>Привязать квитанцию</Button>
      <p>{run && current ? "Привязан: "+run : run ? "Старая квитанция больше не в актуальном списке. Выберите новый прогон." : "Привязка не установлена"}</p>
      {rejected ? <p className="text-red-700 font-semibold">Отклонено. Выпуск заблокирован для этого прогона.</p> : <p>{step===6?"Макет завершён: внешней отправки не было.":"Шаг "+(step+1)+" из шести"}</p>}
      <div className="grid gap-2">
        <Button disabled={!current || rejected || step!==0} onClick={current && !rejected && step===0 ? set("step",1) : toast("Нужна новая квитанция")}>1 · Смоделировать выгрузку</Button>
        <Button disabled={!current || rejected || step!==1} onClick={current && !rejected && step===1 ? set("step",2) : toast("Сначала выгрузка")}>2 · Передать на проверку</Button>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!current || rejected || step!==2} onClick={current && !rejected && step===2 ? set("step",3) : toast("Сначала проверка")}>3 · Согласовать</Button>
          <Button variant="outline" disabled={!current || rejected || step!==2} onClick={current && !rejected && step===2 ? batch(set("rejected",true),append("blacklist",run)) : toast("Возврат доступен только на этапе согласования")}>Вернуть на доработку</Button>
        </div>
        <Button disabled={!current || rejected || step!==3} onClick={current && !rejected && step===3 ? set("step",4) : toast("Нужно согласование")}>4 · Собрать тестовый пакет</Button>
        <Button disabled={!current || rejected || step!==4} onClick={current && !rejected && step===4 ? set("step",5) : toast("Нужен пакет")}>5 · Смоделировать проверку печати</Button>
        <Button disabled={!current || rejected || step!==5} onClick={current && !rejected && step===5 ? set("step",6) : toast("Нужна проверка печати")}>6 · Смоделировать передачу</Button>
      </div>
    </CardContent>
  </Card>
</Widget>
