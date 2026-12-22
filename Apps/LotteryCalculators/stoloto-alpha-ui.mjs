import { $, money, n, percent, pretty, chance, pauses, bounded, escapeHtml,
  table, choice, countText, metrics, message, formatClock, horizons, storage,
  bindHorizon,startArchive, initRange, filterDraws } from './stoloto-common.mjs';
// Одна и та же страница анализа, разные журналы и поля билета.
export function mountAlpha({variant,gameTitle,code,sampleId,profile=variant,sharedTitle},math) {
  const {analyze,backtest,systemTicket,ticketSeries,LABELS,categoryCount,isPrize,isJackpot,
    drawPayout,PRIZE_P,JACKPOT_P,PRICE,CATEGORIES,TOTAL,HIT_WAYS,K,N,
    FIELD,SUM_MIN,SUM_MAX,model,PAYOUTS,WINDOW}=math;
  const dual=variant==='alfa';
  const fieldNames=dual?['numbers','second']:['numbers'];
  const prizeRule=dual?'Для приза нужны хотя бы два совпадения в одном поле. За 1+1 приза нет.':'Для приза нужны хотя бы два совпадения из пяти.';
  const groupRule=dual?'Для 1+3 и 3+1 используется одна призовая категория.':'Порядок чисел внутри комбинации не влияет на результат.';
  const jackpot=dual?'4+4':'Все 5';
  const categories=dual?'12 категорий':'4 категории';
  const sampleRule=dual?'За 4+3 и 4+4 подтверждённых сумм в образце нет. Остальные суммы, кроме фиксированных 250 ₽ за 2+1, могут меняться.':'Сумма за пять совпадений зависит от тиража и числа победителей.';
  const {read,persist,readJournal}=storage('fc.stoloto.'+profile+'.v1.');
  const normalize=x=>dual?math.normalize(x):{numbers:math.normalize(x.numbers)};
  const sums=x=>dual?sum(x.numbers)+' / '+sum(x.second):String(sum(x.numbers));
  function matches(a,b){
    if(dual)return math.matches(a,b);
    const index=math.matches(a.numbers,b.numbers);
    return {index,label:String(index)};
  }
  function forecast(rows,window){
    const p=math.forecast(rows,window);
    if(!dual&&p.ready)for(const m of Object.keys(methods))p[m]={numbers:p[m]};
    return p;
  }
  const payoutName=k=>isJackpot(k)?'Суперприз':isPrize(k)?(PAYOUTS[k]===null?'Неизвестно':money(PAYOUTS[k])):'Без приза';

  const fields=Array.from({length:N},(_,i)=>i+1);
  const methods={frequent:'Частые числа',rare:'Редкие числа',overdue:'Длинные паузы'};
  const descriptions={
    frequent:'Взяты самые частые числа за выбранную историю.',
    rare:'Взяты самые редкие числа, включая те, что не выпадали.',
    overdue:'Выбраны числа с самой длинной текущей паузой в пределах истории метода.'
  };
  const parts=dual?{numbers:'Поле 1',second:'Поле 2',sums:'Сумма 1',secondSums:'Сумма 2',allSums:'Общая сумма',
    odd:'Нечётные 1',secondOdd:'Нечётные 2',parity:'Чётность сумм',repeats:'Повторы 1',secondRepeats:'Повторы 2',overlap:'Общие в полях'}:{
      numbers:'Числа',odd:'Нечётные',sums:'Суммы',repeats:'Повторы',adjacent:'Соседние пары',parity:'Чётность суммы'};
  const empty=()=>dual?{numbers:[],second:[]}:{numbers:[]};
  const validField=a=>Array.isArray(a)&&a.length===K&&a.every(k=>Number.isInteger(k)&&k>=1&&k<=N)&&new Set(a).size===K;
  const validSet=x=>x&&fieldNames.every(key=>validField(x[key]));
  const same=(a,b)=>fieldNames.every(key=>a[key].join()===b[key].join());
  const digits=(x,mark=empty())=>`<div class="picks">${fieldNames.map((key,i)=>x[key].map(v=>
    `<b title="Поле ${i+1}" class="${i?'other ':''}${mark[key].includes(v)?'match':''}">${v}</b>`).join('')).join('')}</div>`;
  const combo=x=>dual?`${x.numbers.join(' ')} <strong> / ${x.second.join(' ')}</strong>`:x.numbers.join(' ');
  const sum=arr=>arr.reduce((a,b)=>a+b,0);
  const level=(k,d)=>isJackpot(k)?'Суперприз':isPrize(k,d)?'Приз':'Без приза';
  const groupName=k=>{
    if(!dual)return LABELS[k];
    const [a,b]=LABELS[k].split('+');
    return a===b?LABELS[k]:LABELS[k]+' или '+b+'+'+a;
  };
  const chanceText=p=>p!=null&&p>0&&p<.0001?(100*p).toLocaleString('ru-RU',{maximumSignificantDigits:4})+'%':percent(p);
  const latest=()=>draws.at(-1);
  const validMethod=m=>typeof m==='string'&&Object.hasOwn(methods,m);
  let sets=read('sets').filter(validSet).map(normalize).slice(0,100);
  let journal=readJournal(x=>x&&validSet(x)&&validMethod(x.method)&&
    Number.isInteger(x.start)&&x.start>=1&&x.start<=1e7&&Number.isInteger(x.horizon)&&bounded(x.horizon,1,1000)&&
    Number.isInteger(x.window)&&bounded(x.window,1,10000)&&Number.isSafeInteger(x.created)&&x.created>0&&x.created<8640000000000000);
  let draws=[], index=new Map(), sample=[], stats=null;
  let tab='stats', part='numbers', metric='number_1', horizon=5, order='default', method='frequent', windowSize=WINDOW;
  let active=sets.length?normalize(sets[0]):empty(),field2=0, page=0, query='', by='all', openRecord=null, openDraw=null, sortNumbers=false;
  let systemMain=K,systemSecond=K,finance='archive',tickets=1,periods=1,identical=false,searchMode='auto';
  const modelPrices=()=>`Модель по тиражу № ${sampleId}, одна комбинация за ${money(PRICE)}. ${sampleRule}`;

  let cachedTest=null, selectedGroup='prize';
  function changeTab(next) {
    tab=next;message('');render();window.scrollTo(0,0);
  }
  function render() {
    document.querySelectorAll('nav [data-tab]').forEach(x=>x.dataset.tab===tab?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));
    $('log-count').textContent=journal.length;
    $('toolbar').hidden=!draws.length||['log','help'].includes(tab);
    document.querySelector('.ahead').hidden=tab==='archive';
    if(tab==='help'||tab==='log'){$('content').innerHTML=tab==='help'?help():journalView();return;}
    if(!draws.length){$('content').innerHTML='<div class="panel empty">Проверьте соединение и нажмите «Обновить архив».</div>';return;}
    const period=$('period').value;
    if(period==='latest-price'||period==='latest-rules'){
      $('ranges').hidden=true;
      const span=priceRuns(draws,1,period==='latest-price'?'price':'rules')[0];
      sample=draws.slice(-span.count);
    }else sample=filterDraws(draws);
    if(!sample.length){
      $('selection').textContent='Нет тиражей в этом диапазоне';
      $('content').innerHTML='<div class="panel empty"><h2>Нет данных за выбранный период</h2><button class="flow" data-action="reset">Показать весь архив</button></div>';return;
    }
    const ticket=tab==='sets'&&validSet(active)?active:null;
    stats=analyze(sample,dual?{horizon,ticket}:{horizon,numbers:ticket?.numbers??null});
    $('selection').textContent=`№ ${stats.firstId}–${stats.lastId} · ${countText(stats.count)}${stats.missing?` · пропущено ${stats.missing}`:''}`;
    $('content').innerHTML=({stats:analysisView,forecast:forecastView,sets:setsView,archive:archiveView})[tab]();
  }
  function events() {return part==='parity'?Object.values(stats.parity):stats[part];}
  function analysisView(){
    const ev=events();
    const selected=ev.find(e=>e.key===metric)||ev[0];
    const sorted=[...ev];
    if(order!=='default')sorted.sort((a,b)=>(b[order]??-1)-(a[order]??-1));
    const buttons=Object.entries(parts).map(([k,label])=>`<button data-group="${k}" aria-pressed="${part===k}" class="${part===k?'selected':''}">${label}</button>`).join('');
    const rows=sorted.map(e=>`<tr class="${e.key===selected.key?'active':''}"><td><button class="link" data-event="${e.key}">${e.label}</button></td><td>${e.hits}</td><td>${percent(e.frequency)}</td><td>${chanceText(e.p)}</td><td>${pauses(e)}</td><td>${n(e.average)}</td><td>${n(e.record)}</td><td class="amount">${chanceText(e.chance)}</td></tr>`).join('');
    const tiles=items=>items.map(e=>`<button class="cell" aria-pressed="${selected.key===e.key}" data-event="${e.key}" title="${e.label} · ${e.hits} из ${stats.count} · пауза ${pauses(e)}"><b>${e.value}</b><span>${percent(e.frequency)}</span><i style="width:${100*e.frequency}%"></i></button>`).join('');
    const detail=`<section class="panel accent" id="detail"><div class="head"><h2>${selected.label}</h2><span class="tag">${n(selected.hits)} из ${n(selected.observations)}</span></div>
      <p class="quiet">${selected.lastId?`Последний раз в тираже № ${selected.lastId}`:'Нет совпадений в выбранном периоде'}</p>
      ${metrics([['Частота',percent(selected.frequency)],['Теория',chanceText(selected.p)],['Пауза сейчас',pauses(selected)],['Рекорд паузы',n(selected.record)]])}
      <p class="note">Под каждым числом указана частота за выбранный период. Теоретический шанс от неё не зависит.</p>
      <div class="band"><small>Хотя бы раз за ${countText(horizon)}</small><div class="row"><strong>${chanceText(selected.chance)}</strong><button class="link compact push" data-tab="forecast">К прогнозу →</button></div></div></section>`;
    return `<div class="grid"><section class="panel"><div class="head"><h2>${dual?'Поле 1 · частота чисел':'Частота чисел'}</h2><span class="tag">${K} из ${N} · ${percent(K/N)}</span></div>
      <div class="heat">${tiles(stats.numbers)}</div>
      ${dual?`<div class="field-two"><div class="head"><h2>Поле 2</h2><span class="tag">${K} из ${N} · ${percent(K/N)}</span></div>
      <div class="heat">${tiles(stats.second)}</div></div>`:'<p class="note">Выберите число, чтобы узнать его частоту и паузы между выпадениями.</p>'}</section>${detail}</div>
      <section class="panel"><div class="head"><h2>События и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['default','По порядку'],['hits','По частоте'],['current','По текущей паузе'],['record','По рекорду']],order)}</select></label></div>
      <div class="choices bleed">${buttons}</div>
      ${['repeats','secondRepeats'].includes(part)?`<p class="sub">Сравниваем только соседние тиражи без пропусков. Доступно пар — ${n(stats.transitions)}.</p>`:''}
      ${part==='adjacent'?'<p class="sub">Считаем пары чисел с разницей 1 независимо от порядка их выпадения. В наборе 8, 9, 10 две такие пары.</p>':''}
      ${part==='overlap'?'<p class="sub">Сколько одинаковых чисел выпало в двух полях одного тиража. Для совпадения с билетом важна принадлежность к полю.</p>':''}
      ${table(['Событие','Выпало','Частота','Теория','Пауза','Средняя','Рекорд',`За ${countText(horizon)}`],rows,'id="events"')}
      <p class="note">Пауза измеряется в тиражах. Знак ≥ означает, что известна только нижняя граница. Для среднего и рекорда берём завершённые интервалы без пропусков.</p></section>`;
  }
  function testsForSample() {
    const key=[stats.firstId,stats.lastId,stats.count,windowSize].join('/');
    if(cachedTest?.key!==key)cachedTest={key,data:backtest(sample,{window:windowSize,limit:0})};
    return cachedTest.data;
  }
  function forecastView(){
    const pred=forecast(sample,windowSize), test=testsForSample(), start=stats.lastId+1;
    const replay=stats.lastId!==latest().id;
    const target=horizon===1?`№ ${start}`:`№ ${start}–${start+horizon-1}`;
    const choices=`<div class="row"><label class="inline">Метод <select id="method">${choice(Object.entries(methods),method)}</select></label>
      <label class="inline">История <select id="window-size">${choice([1,2,3,5,7,10,15,20,30,50,100,200,500].map(k=>[k,countText(k)]),windowSize)}</select></label></div>`;
    const record=pred.ready?`<div id="forecast-label">${dual?'Поле 1 · 4 числа &nbsp; / &nbsp; Поле 2 · 4 числа':'5 чисел из 36'}</div><div id="prediction">${digits(pred[method])}</div><p class="sub">${descriptions[method]} При равенстве выбираем меньший номер.</p>
      <div class="row">${replay?'<span class="muted">Для записи выберите период по последний тираж.</span>':'<button id="save-prediction" class="primary" data-action="save-prediction">Записать в журнал</button>'}
      <button data-action="forecast-set">Проверить набор</button></div>`:`<p class="notice flow">Есть ${countText(pred.available)} подряд. Уменьшите историю метода или расширьте период.</p>`;
    const scores=Object.entries(methods).map(([k,label])=>{
      const sc=test[k],costs=finance==='archive'?sc.historical:model(sc.distribution);
      const missing=costs.missingPayouts>0?
        `<small class="quiet">Известно ${money(costs.knownWon??costs.fixedPayout)} · без суммы ${costs.missingPayouts}</small>`:'';
      return `<tr class="${k===method?'active':''}"><td><button class="link" data-method="${k}">${label}</button></td><td>${n(sc.hits)}</td><td>${percent(sc.rate)}</td><td>${n(sc.jackpots)}</td><td>${n(dual?sc.averageFirst:sc.average)}</td>${dual?`<td>${n(sc.averageSecond)}</td>`:''}<td>${money(costs.cost)}</td><td>${money(finance==='archive'?costs.won:costs.payout)}${missing}</td><td>${money(costs.net)}</td></tr>`;
    }).join('');
    const groups=[['prize','Приз · '+categories,PRIZE_P],['jackpot','Суперприз · '+jackpot,JACKPOT_P],
      ...HIT_WAYS.map((w,k)=>[String(k),`Совпадения · ${groupName(k)}`,w/TOTAL])];
    const p=groups.find(g=>g[0]===selectedGroup)[2];
    return `<div class="grid"><section class="panel"><div class="head"><h2>${replay?'Исторический расчёт':'Прогноз'} ${target}</h2></div>${choices}${record}</section>
    <section class="panel accent"><div class="super">Одна комбинация · ${dual?'4 + 4':'5 из 36'}</div><div class="hero">${percent(PRIZE_P)}</div><p class="muted">Шанс на выплату за один тираж</p>
    <div class="band flow">Суперприз · ${jackpot.toLowerCase()}<br><strong>1 из ${n(TOTAL)}</strong></div><p class="note">${prizeRule} Прошлые тиражи не меняют шансы следующего.</p></section></div>
    <section class="panel"><div class="head"><h2>Шанс хотя бы один раз за серию</h2><select id="probability" aria-label="Событие">${choice(groups,selectedGroup)}</select></div>
    ${horizons(p,horizon,chanceText)}</section>
    <section class="panel"><div class="head"><h2>Проверка на архиве</h2><span id="test-count" class="tag" data-count="${test.tested}">${countText(test.tested)}</span></div>
    ${sharedTitle&&test.tested<50
      ?`<p class="sub short-history">Для одной проверки нужно ${countText(windowSize+1)} подряд. ${test.tested?'Один призовой результат меняет долю на '+n(100/test.tested)+' п. п. при таком числе проверок.':'Расширьте период или сократите историю метода.'}</p>`
      :test.tested>0&&test.tested<50?'<p class="sub short-history">История пока короткая. Доля призовых результатов может сильно измениться даже после одного тиража.</p>':''}
    ${test.tested?`<p class="sub">Цели № ${test.firstId}–${test.lastId}. Перед каждой целью брались только предыдущие ${countText(windowSize)} подряд. Ожидаемое число призовых исходов по теории — ${n(test.frequent.expected)}.</p>
    <div class="row finance-controls"><label class="inline">Расчёт <select id="finance">${choice([['archive','Архив ×1'],['model','Условный тариф']],finance)}</select></label></div>
    ${table(['Метод','Призовых','Доля',jackpot,...(dual?['Среднее · поле 1','Среднее · поле 2']:['В среднем угадано']),'Расход','Выплаты','Итог'],scores,'id="backtest"')}
    <p class="note">Метод пересчитывается перед каждым тиражом. ${finance==='archive'?'Используем цену и выплаты на одного победителя из архива. Прочерк означает, что сумма не подтверждена.':modelPrices()} В журнале набор фиксируется на всю серию.</p>`:'<p>Для проверки нужна непрерывная история и ещё один тираж после неё.</p>'}</section>`;
  }

  function savePrediction(){
    const pred=forecast(sample,windowSize);
    if(!pred.ready||latest().id!==stats.lastId)return;
    const row={start:stats.lastId+1,horizon,method,window:windowSize,...pred[method],created:Date.now()};
    const existing=journal.find(x=>x.start===row.start&&x.horizon===horizon&&x.method===method&&x.window===windowSize&&same(x,row));
    if(existing){openRecord=null;changeTab('log');message('Этот прогноз уже записан. Исходная дата сохранена.');return;}
    const next=[row,...journal];
    if(!persist('journal',next))return;
    journal=next;openRecord=null;changeTab('log');message('Набор зафиксирован. Нажмите на номера тиражей, чтобы увидеть ход проверки.');
  }
  function journalView(){
    const rows=journal.map((x,i)=>{
      const expanded=x===openRecord;
      let known=0,prizes=0,jackpots=0,late=0,info='';
      for(let id=x.start;id<x.start+x.horizon;id++){
        const d=index.get(id);
        const early=d&&Date.parse(`${d.date}T${d.time}+03:00`)<=x.created;
        const result=d&&!early?matches(x,d):null,k=result?.index??null;
        if(early)late++;
        if(k!==null){known++;if(isPrize(k,d))prizes++;if(isJackpot(k))jackpots++;}
        if(expanded){
          const label=!d?(latest()?.id>=id?'Пропуск':'Ожидание'):early?'До записи':level(k,d);
          info+=`<tr><td>№ ${id}</td><td>${d?pretty(d.date)+' · '+d.time:'—'}</td><td>${d?digits(d,x):'—'}</td><td>${result?.label??'—'}</td><td>${label}</td></tr>`;
        }
      }
      const done=known+late===x.horizon;
      const label=done?(known?'Завершён':'Вне проверки'):latest()?.id>=x.start+x.horizon-1?'Пропуски':known||late?'Идёт проверка':'Ожидание';
      const extra=expanded?`<tr><td colspan="7"><div class="series">${table(['Тираж','Время, МСК','Результат','Угадано','Статус'],info)}</div></td></tr>`:'';
      return `<tr><td><button class="link" data-record="${i}" aria-expanded="${expanded}">${expanded?'▾':'▸'} ${x.start}${x.horizon>1?'–'+(x.start+x.horizon-1):''}</button><small class="quiet">${formatClock(x.created)}</small></td>
        <td>${methods[x.method]}<small class="quiet">История ${x.window}</small></td><td><button class="link" data-journal-set="${i}" title="Открыть в моих наборах">${combo(x)}</button></td>
        <td>${known} из ${x.horizon}${late?`<small class="quiet">Исключено ${late}</small>`:''}</td><td>${known?prizes:'—'}</td><td>${known?jackpots:'—'}</td><td><span class="tag ${prizes?'ok':''}">${label}</span></td></tr>${extra}`;
    }).join('');
    return `<section class="panel"><div class="head"><h2>Журнал прогнозов</h2><button class="primary" data-tab="forecast">К прогнозу</button></div>
    ${rows?table(['Тиражи · запись, МСК','Метод','Набор','Проверено','Призовых',jackpot,'Статус'],rows,'id="journal"'):'<p class="empty">Выберите метод на вкладке «Прогноз» и нажмите «Записать в журнал».</p>'}
    <p class="note">Нажмите на диапазон тиражей для подробной проверки. Выделены совпавшие числа. Учитываются только результаты с временем розыгрыша позже записи. Пропущенные тиражи остаются без оценки до загрузки.</p></section>`;
  }
  function randomField(){
    const bag=fields.slice();
    for(let i=0;i<K;i++){
      const span=N-i;
      const bytes=new Uint8Array(1);
      do {crypto.getRandomValues(bytes);} while(bytes[0]>=256-256%span);
      const j=i+(bytes[0]%span);
      [bag[i],bag[j]]=[bag[j],bag[i]];
    }
    return bag.slice(0,K);
  }
  function selectSet(ticket) {
    active=normalize(ticket);by='all';page=0;changeTab('sets');
  }
  function saveSet(){
    if(!validSet(active)||sets.some(s=>same(s,active)))return;
    if(sets.length>=100){message('Можно сохранить до 100 наборов. Удалите один из ранее сохранённых.',true);return;}
    const next=[normalize(active),...sets];
    if(!persist('sets',next))return;
    sets=next;render();message('Набор сохранён на этом компьютере.');
  }
  function systemView(){
    const result=ticketSeries(tickets,periods,1,identical);
    const coverage=systemTicket(systemMain,dual?systemSecond:undefined);
    const sizes=fields.slice(K-1).map(v=>[v,v]);
    return `<section class="panel system" id="system-summary" data-lines="${result.lines}" data-cost="${result.cost}">
      <div class="head"><h2>Стоимость и шансы серии</h2><span class="tag">Одна комбинация · ${money(PRICE)}</span></div>
      <div class="row"><label class="inline">Билетов на тираж <input id="ticket-count" type="number" min="1" max="1000" value="${tickets}"></label>
      <label class="inline">Тиражей <input id="draw-count" type="number" min="1" max="1000" value="${periods}"></label>
      <label class="inline">Комбинации <select id="ticket-mode">${choice([['random','Случайные'],['same','Копии одного билета']],identical?'same':'random')}</select></label></div>
      <div class="metrics"><div><small>Билетов за серию</small><b id="system-lines">${n(result.lines)}</b></div>
      <div><small>Стоимость серии</small><b>${money(result.cost)}</b></div>
      <div><small>Хотя бы один приз</small><b>${chanceText(result.prize)}</b></div>
      <div><small>Хотя бы один суперприз</small><b>${chanceText(result.jackpot)}</b></div></div>
      <p class="note">${identical?'У копий одного набора в одном тираже исход общий. Вероятность зависит только от числа тиражей.':'Считаем, что у каждого билета в каждом тираже новая случайная комбинация, независимая от других. Для известных пересекающихся наборов шансы могут отличаться.'}</p>
    </section>
    <section class="panel system" id="coverage" data-lines="${coverage.lines}" data-cost="${coverage.cost}">
      <div class="head"><h2>Развёрнутый набор</h2><span class="tag">Теоретический расчёт</span></div>
      <div class="row"><label class="inline">${dual?'Чисел в поле 1':'Отмечено чисел'} <select id="system-main">${choice(sizes,systemMain)}</select></label>
      ${dual?`<label class="inline">Чисел в поле 2 <select id="system-second">${choice(sizes,systemSecond)}</select></label>`:''}</div>
      <div class="metrics"><div><small>Комбинаций</small><b>${n(coverage.lines)}</b></div>
      <div><small>За один тираж</small><b>${money(coverage.cost)}</b></div>
      <div><small>Хотя бы один приз</small><b>${chanceText(coverage.prize)}</b></div>
      <div><small>Суперприз</small><b>${chanceText(coverage.jackpot)}</b></div></div>
      <p class="note">Расчёт для всех ${dual?'пар четвёрок в двух полях':'пятёрок'} из отмеченных чисел. Пересечения учтены. Такой набор может быть недоступен для покупки одним билетом. Выигрыш может оказаться меньше расходов.</p>
    </section>`;
  }

  function setsView(){
    const ready=validSet(active);
    const saved=sets.some(s=>same(s,active));
    const picks=(key,tag)=>fields.map(k=>`<button data-${tag}="${k}" aria-pressed="${active[key].includes(k)}" ${active[key].length===K&&!active[key].includes(k)?'disabled':''}>${k}</button>`).join('');
    let financial=`<p class="sub">${dual?'Отметьте по четыре числа в каждом поле.':'Отметьте пять разных чисел.'} Здесь появятся расходы и выплаты за выбранный период.</p>`;
    let distribution='';
    if(ready){
      const sc=stats.saved.score;
      const hist=sc.historical,estimate=model(sc.distribution);
      const gaps=[];
      if(hist.missingPrices)gaps.push(`без цены — ${hist.missingPrices}`);
      if(hist.missingPayouts)gaps.push(`без суммы приза — ${hist.missingPayouts}`);
      const note=gaps.length?`Неполные данные по тиражам (${gaps.join(', ')}). Известные расходы — ${money(hist.knownCost)}, выплаты — ${money(hist.knownWon)}. Итог не определён.`:'Использованы опубликованные суммы на одного победителя. При ином числе победителей выплата могла бы измениться.';
      financial=`<div class="row"><span class="tag">Призовые тиражи · ${n(sc.hits)} из ${n(stats.count)}</span><span class="tag">Суперпризы · ${n(sc.jackpots)}</span></div>
        ${metrics([['Расход',money(hist.cost)],['Выплаты',money(hist.won)],['Итог',money(hist.net)],['Доля призовых',percent(sc.rate)]])}
        <p class="note">${note}</p><div class="band flow">В среднем угадано за тираж</div>
        ${metrics(dual?[['Поле 1',n(sc.averageFirst)],['Поле 2',n(sc.averageSecond)]]:[['Чисел',n(sc.average)]])}
        <p class="note">${groupRule}</p>
        <div class="band flow">Условный тариф · ${money(PRICE)} за тираж</div>
        ${metrics([['Расход',money(estimate.cost)],['Известные призы',money(estimate.fixedPayout)],['Итог',money(estimate.net)]])}
        <p class="note">${sampleRule} В этом сравнении один тариф действует на весь период.</p>`;
      const rows=stats.saved.distribution.map(e=>`<tr class="${e.hits&&isPrize(e.value)?'active':''}"><td>${groupName(e.value)}</td><td>${e.hits}</td><td>${percent(e.frequency)}</td><td>${chanceText(e.p)}</td><td>${pauses(e)}</td><td>${n(e.record)}</td><td>${payoutName(e.value)}</td></tr>`).join('');
      distribution=`<section class="panel"><div class="head"><h2>Совпадения с набором</h2><button data-action="show-hits" class="compact">Призовые тиражи →</button></div>
      ${table(['Угадано','Тиражей','Частота','Теория','Пауза','Рекорд','Модель ×1'],rows,'id="distribution"')}
      <p class="note">За ${countText(horizon)} шанс хотя бы одного приза — ${percent(stats.saved.prize.chance)}, суперприза — ${chanceText(stats.saved.jackpot.chance)}. Расчёты до налогов, без акций.</p></section>`;
    }
    const savedRows=sets.map((x,i)=>`<tr class="${same(x,active)?'active':''}"><td><button class="link" data-saved="${i}">${combo(x)}</button></td><td>${sums(x)}</td><td>${ready?matches(active,x).label:'—'}</td><td><button class="link danger" data-remove="${i}">Удалить</button></td></tr>`).join('');
    return `<div class="grid equal"><section class="panel"><div class="head"><h2>Мой набор</h2><span id="pick-count" class="tag">${active.numbers.length} из ${K}${dual?` · ${active.second.length} из ${K}`:''}</span></div>
      <div class="choice-line"><strong>${dual?'Поле 1':'Числа'}</strong><small>Выберите ${K} из ${N}</small></div>
      <div class="pick-grid">${picks('numbers','pick')}</div>
      ${dual?`<div class="field-two"><div class="choice-line"><strong>Поле 2</strong><small>Выберите ${K} из ${N}</small></div>
      <div class="pick-grid">${picks('second','second')}</div></div>`:''}
      <div class="choices flow"><button class="primary" data-action="save-set" ${!ready||saved?'disabled':''}>${saved?'Сохранено':'Сохранить'}</button>
      <button data-action="random">Случайный</button><button data-action="clear-set">Очистить</button></div>
      <p class="note">${dual?'Во втором поле можно повторить число из первого. ':''}Для замены числа в заполненном поле сначала снимите с него выделение.</p>
      </section><section class="panel accent"><div class="head"><h2>Цены и выплаты архива ×1</h2></div>${financial}</section></div>
      ${systemView()}
      <section class="panel"><div class="head"><h2>Сохранённые наборы</h2><span class="tag">${sets.length} из 100</span></div>
      ${savedRows?table(['Набор',dual?'Суммы полей':'Сумма','Общие с моим набором','Действие'],savedRows,'id="saved-sets"'):'<p class="sub">Сохраните набор, чтобы быстро открыть его при следующем запуске.</p>'}</section>${distribution}`;
  }
  // Split at gaps as well as price changes, even when a tariff returns later.
  function priceRuns(rows,limit,mode='both'){
    const spans=[];
    for(let i=rows.length-1;i>=0;i--){
      const row=rows[i],span=spans.at(-1),categories=categoryCount(row);
      if(span&&(mode==='rules'||span.price===row.price)&&(mode==='price'||span.categories===categories)&&row.id===span.start-1){
        span.start=row.id;
        span.count++;
      } else {
        if(spans.length>=limit)break;
        spans.push({start:row.id,end:row.id,price:row.price,categories,count:1});
      }
    }
    return spans;
  }
  function priceHistory(){
    const spans=priceRuns(sample,4);
    const items=spans.map(s=>`<button class="price-span" data-price-start="${s.start}" data-price-end="${s.end}">
      <strong>${money(s.price)}</strong><span>${countText(s.count)}</span>
      <small>№ ${s.start}${s.end!==s.start?'–'+s.end:''} · ${s.categories?s.categories+' кат.':'нет таблицы'}</small></button>`).join('');
    return `<section class="panel prices"><div class="head"><h2>Цена и призовые категории</h2><span class="tag">За выбранный период</span></div>
      <div class="price-grid">${items}</div>
      <p class="note">Здесь показаны последние периоды с одной ценой и призовой таблицей одного размера до применения поиска. Нажмите на цену, чтобы выбрать эти тиражи для анализа. При одной цене суммы выплат могли различаться.</p></section>`;
  }
  function archiveView(){
    const chosen=validSet(active);
    const recent=[...sample].reverse();
    const text=query.trim().replace(/^№\s*/,'');
    const required=text?text.split(/[,\s;]+/).filter(Boolean).map(Number):[];
    const byId=required.length===1&&(searchMode==='auto'||query.trim().startsWith('№'));
    const filtered=recent.filter(d=>{
      if(field2&&!d.second.includes(field2))return false;
      if(text&&!(byId?d.id===required[0]:required.length&&required.every(k=>d.numbers.includes(k))))return false;
      if(by==='all'||!chosen)return true;
      const k=matches(active,d).index;return by==='prize'?isPrize(k,d):k===Number(by);
    });
    const pages=Math.max(1,Math.ceil(filtered.length/40));page=Math.min(pages-1,Math.max(0,page));
    const rows=filtered.slice(page*40,(page+1)*40).map(d=>{
      const result=chosen?matches(active,d):null,k=result?.index??null;
      const amount=k===null?null:drawPayout(k,d);
      const source=sortNumbers?normalize(d):d;
      const expanded=openDraw===d.id;
      const info=expanded?`<tr><td colspan="7"><div class="row"><b>${categoryCount(d)?'Выплаты ×1':'Нет опубликованной таблицы'}</b>${LABELS.slice(0,categoryCount(d)??0).map((label,i)=>`<span class="tag">${dual?label:K-i} · ${money(d.payouts?.[i]||null)}</span>`).join('')}<button class="compact" data-draw-set="${d.id}">В мои наборы</button></div></td></tr>`:'';
      return `<tr data-draw-id="${d.id}"><td><button class="link" aria-expanded="${expanded}" data-draw="${d.id}">${expanded?'▾':'▸'} № ${d.id}</button></td><td>${pretty(d.date)}<small class="quiet">${d.time}</small></td>
      <td>${digits(source,active)}</td><td>${sums(d)}</td><td>${money(d.price)}</td><td>${result?.label??'—'}</td><td>${money(amount)}</td></tr>${info}`;
    }).join('');
    const options=[['all','Все тиражи'],['prize','Только призовые'],...HIT_WAYS.map((_,k)=>[String(k),`Угадано · ${groupName(k)}`])];
    return `${priceHistory()}<section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag">${n(filtered.length)} из ${n(sample.length)}</span></div>
    <div class="row"><input id="search" type="search" aria-label="Номер тиража или числа" value="${escapeHtml(query)}" placeholder="${searchMode==='auto'?'№ тиража или несколько чисел':dual?'Числа поля 1':'Числа в билете'}" maxlength="80">
    <select id="search-mode" aria-label="Что искать">${choice([['auto','Номер тиража'],['numbers',dual?'Числа поля 1':'Числа в билете']],searchMode)}</select>
    ${dual?`<select id="second-filter" aria-label="Второе поле">${choice([[0,'Поле 2 · все'],...fields.map(v=>[v,`Поле 2 · ${v}`])],field2)}</select>`:''}
    <select id="type" aria-label="Совпадения" ${chosen?'':'disabled'}>${choice(options,by)}</select>
    <button class="compact" data-action="clear-query">Сбросить</button>
    <label class="inline"><input type="checkbox" id="sort-numbers" ${sortNumbers?'checked':''}>По возрастанию</label></div>
    <p class="sub">${chosen?`Мой набор · ${combo(active)}. Совпадения выделены цветом.`:'Для подсчёта совпадений отметьте числа на вкладке «Мои наборы».'} Время московское.</p>
    ${rows?table(['Тираж','Дата',dual?'Поле 1 и поле 2':'Числа',dual?'Суммы полей':'Сумма','Цена','Угадано','Выплата'],rows,'id="archive-rows"'):'<p class="empty">Нет подходящих тиражей. Проверьте период и условия поиска.</p>'}
    <div class="pagination row"><button data-page="-1" ${page?'':'disabled'}>← Новее</button><span>${page+1} из ${pages}</span><button data-page="1" ${page+1<pages?'':'disabled'}>Старше →</button></div>
    <p class="note">${groupRule} Для поиска отдельных чисел переключите режим поиска. Знак № всегда означает номер тиража. Нажмите на номер для просмотра выплат. Прочерк в призовой категории означает, что в архиве нет подтверждённой суммы на одного победителя. По умолчанию числа идут в порядке выпадения.</p></section>`;
  }

  function help(){
    const source='https://www.lotonews.ru/draws/archive/'+code;
    const game=sharedTitle
      ?(dual?'Выберите в каждом поле по четыре разных числа от 1 до 20. Одно и то же число может быть в обоих полях.':'Выберите пять разных чисел от 1 до 36. В билете одно поле без бонусного числа.')
        +` Розыгрыши и архив общие с игрой «${sharedTitle}». Наборы, журнал и тема сохраняются отдельно.`
      :dual?'В каждом из двух полей выберите по четыре разных числа от 1 до 20. Числа могут повторяться между полями. Альтернативное название игры — «Альфа-Мания 4×20».':'Выберите пять разных чисел от 1 до 36. В игре одно поле без бонусного числа. Второе название — «Альфа-Мания». Для «Спортлото 5 из 36» с дополнительным числом предусмотрен отдельный калькулятор.';
    const formula=dual?`В каждом поле C(20, 4) = ${n(FIELD)} вариантов. Для k совпадений подходит C(4, k) × C(16, 4 − k) вариантов. Количества для полей перемножаются. Симметричные исходы объединяются.`:'Для k совпадений подходит C(5, k) × C(31, 5 − k) вариантов.';
    return `<section class="panel"><div class="head"><h2>Как работает «${gameTitle}»</h2></div>
    <div class="steps">
    <div><h3>Правила игры</h3><p>${game} ${groupRule} ${prizeRule} Суперприз дают за ${dual?'4+4':'пять совпадений'}.</p></div>
    <div><h3>История розыгрышей</h3><p>Первый тираж прошёл ${dual?'3 декабря':'14 марта'} 2026 года. Время московское. Результаты загружаются из <a target="_blank" rel="noopener noreferrer" href="${source}">архива «Лотоновостей»</a>. ${dual||sharedTitle?'':'Первый тираж взят из общего архива «Альфа-Мании». '}Нажмите на номер для просмотра выплат. Если в категории не было победителей, точная сумма на одного победителя неизвестна.</p></div>
    <div><h3>Частоты и паузы</h3><p>Шанс выпадения числа в поле равен ${percent(K/N)}. Сумма чисел в поле — от ${SUM_MIN} до ${SUM_MAX}. ${dual?'Общая сумма — от 20 до 148. Поля можно сравнить по числу общих значений.':'Соседними считаем пары с разницей 1 независимо от порядка чисел.'} Паузы измеряются в тиражах. При вычислении среднего и рекорда пропуски не соединяем.</p></div>
    <div><h3>Прогноз и журнал</h3><p>По умолчанию перед каждым результатом рассматриваем предыдущие ${countText(WINDOW)} подряд. При равенстве берём меньшие номера. Пока наблюдений мало, доля призовых исходов может сильно колебаться. В журнале один прогноз фиксируется на серию. Учитываем только тиражи, прошедшие после записи по часам компьютера.</p></div>
    <div><h3>Шансы и серия</h3><p>Всего ${n(TOTAL)} равновероятных комбинаций. ${formula} Вероятность события хотя бы раз за t независимых испытаний равна 1 − (1 − p)ᵗ. Копии одной комбинации в одном тираже считаются одним испытанием. Частоты прошлых розыгрышей не повышают шансы в следующем.</p></div>
    <div><h3>Расчёты и ограничения</h3><p>Архивный расчёт использует опубликованные цены и суммы на одного победителя. При другом числе победителей выплата могла бы измениться. В условной модели взят пример <a target="_blank" rel="noopener noreferrer" href="${source}/${sampleId}">тиража № ${sampleId}</a>, одна комбинация за ${money(PRICE)}. ${sampleRule} При неизвестной сумме итог не определён. Все расчёты до налогов, без акций.</p></div>
    </div></section>
    <section class="panel"><div class="head"><h2>Шансы по категориям</h2><span class="tag">${categories}</span></div>
    ${table(['Совпадения','Вариантов','Вероятность','Условный тариф'],HIT_WAYS.map((w,k)=>`<tr><td>${groupName(k)}</td><td>${n(w)}</td><td>${chanceText(w/TOTAL)}</td><td>${payoutName(k)}</td></tr>`).join(''))}
    <p class="note">Здесь показаны шансы для одной комбинации. Купить билет в приложении нельзя.</p></section>`;
  }

  document.addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if(!btn||btn.disabled)return;
    const k=btn.dataset;
    if(k.tab)return changeTab(k.tab);
    if(k.event){
      if(btn.classList.contains('cell'))part=k.event.startsWith('number_')?'numbers':'second';
      metric=k.event;render();
      if(!btn.classList.contains('cell')||$('detail').getBoundingClientRect().top>window.innerHeight)$('detail').scrollIntoView({block:'nearest'});
      return;
    }
    if(k.group){part=k.group;metric=events()[0].key;render();return;}
    if(k.method){method=k.method;render();window.scrollTo(0,0);return;}
    if(k.pick||k.second){
      const value=Number(k.pick||k.second),name=k.pick?'numbers':'second';
      if(active[name].includes(value))active[name]=active[name].filter(x=>x!==value);
      else if(active[name].length<K)active[name]=[...active[name],value].sort((a,b)=>a-b);
      by='all';message('');render();
      document.querySelector(`[data-${k.pick?'pick':'second'}="${value}"]`)?.focus({preventScroll:true});return;
    }
    if(k.record!==undefined){const row=journal[+k.record];openRecord=openRecord===row?null:row;render();return;}
    if(k.journalSet!==undefined)return selectSet(journal[+k.journalSet]);
    if(k.saved!==undefined)return selectSet(sets[+k.saved]);
    if(k.remove!==undefined){
      const next=sets.filter((_,i)=>i!==+k.remove);
      if(persist('sets',next)){sets=next;render();message('Набор удалён из сохранённых.');}
      return;
    }
    if(k.priceStart){
      $('period').value='ids';initRange(draws);
      $('from').value=k.priceStart;$('to').value=k.priceEnd;
      field2=0;query='';by='all';page=0;openDraw=null;
      render();$('period').focus({preventScroll:true});return;
    }
    if(k.draw){openDraw=openDraw===+k.draw?null:+k.draw;render();return;}
    if(k.drawSet)return selectSet(index.get(+k.drawSet));
    if(k.page){page+=+k.page;render();window.scrollTo(0,0);return;}
    switch(k.action){
      case 'reset':$('period').value='all';page=0;render();break;
      case 'save-prediction':verifyForecast(savePrediction);break;
      case 'forecast-set':selectSet(forecast(sample,windowSize)[method]);break;
      case 'save-set':saveSet();break;
      case 'random':selectSet({numbers:randomField(),second:dual?randomField():[]});break;
      case 'clear-set':active=empty();by='all';message('');render();break;
      case 'show-hits':field2=0;searchMode='auto';by='prize';page=0;query='';changeTab('archive');break;
      case 'clear-query':field2=0;searchMode='auto';query='';by='all';page=0;openDraw=null;render();break;
    }
  });
  document.addEventListener('input',e=>{
    const el=e.target;
    if(el.id!=='search')return;
    const caret=el.selectionStart;query=el.value;page=0;openDraw=null;
    $('content').innerHTML=archiveView();
    $('search').focus({preventScroll:true});$('search').setSelectionRange(caret,caret);
  });
  document.addEventListener('change',e=>{
    const el=e.target;
    switch(el.id){
      case 'period':if(['ids','dates'].includes(el.value))initRange(draws);page=0;break;
      case 'from':case 'to':page=0;break;
      case 'sort':order=el.value;break;
      case 'window-size':windowSize=+el.value;break;
      case 'system-main':systemMain=Number(el.value);break;
      case 'system-second':systemSecond=Number(el.value);break;
      case 'finance':finance=el.value;break;
      case 'ticket-count':if(bounded(el.value,1,1000))tickets=+el.value;break;
      case 'draw-count':if(bounded(el.value,1,1000))periods=+el.value;break;
      case 'ticket-mode':identical=el.value==='same';break;
      case 'search-mode':searchMode=el.value;page=0;openDraw=null;break;

      case 'method':method=el.value;break;
      case 'probability':selectedGroup=el.value;break;
      case 'second-filter':field2=+el.value;page=0;break;
      case 'type':by=el.value;page=0;break;
      case 'sort-numbers':sortNumbers=el.checked;break;
      default:return;
    }
    message('');render();$(el.id)?.focus({preventScroll:true});
  });
  bindHorizon(()=>horizon,value=>{horizon=value;message('');render();});
  const verifyForecast=startArchive('stoloto'+profile,(rows,checked,changed)=>{
    // The shared loader renders the first field before every snapshot, even if unchanged.
    if(dual&&rows.length){
      const result=rows.at(-1),target=$('latest-digits');
      for(const value of result.second){
        const ball=document.createElement('b');
        ball.textContent=value;ball.title='Поле 2';target.append(ball);
      }
      target.setAttribute('aria-label',`Поле 1 — ${result.numbers.join(', ')}. Поле 2 — ${result.second.join(', ')}`);
    }
    if(!changed)return;
    draws=rows;index=new Map(rows.map(d=>[d.id,d]));cachedTest=null;
    render();
  });
}
