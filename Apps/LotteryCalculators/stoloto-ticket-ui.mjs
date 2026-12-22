import { $, money, n, percent, pretty, chance, pauses, bounded, escapeHtml,
  table, choice, countText, metrics, message, formatClock, horizons, storage,
  bindHorizon,startArchive, initRange, filterDraws } from './stoloto-common.mjs';
export function mountTicket({variant,gameTitle,code,sampleId,compare},math) {
  const {analyze,forecast,backtest,normalize,matches,historical,ticketSeries,model,complement,
    categoryCount,isPrize,isJackpot,drawPayout,PREVIOUS_P,PRIZE_P,JACKPOT_P,PRICE,PAYOUTS,TOTAL,
    HIT_WAYS,K,N,CATEGORIES,MULTIPLIERS,SUM_MIN,SUM_MAX}=math;
  const zabava=variant==='zabava';
  const combo=variant==='combo'||zabava;
  const maxDraws=zabava?5:1000,maxTickets=zabava?30:1000;
  const {read,persist,readJournal}=storage('fc.stoloto.'+variant+'.v1.');
  const fields=Array.from({length:N},(_,i)=>i+1);
  const jackpotName=combo?'0 или 12':'Все 6';
  const currentRule=combo?'0–4 или 8–12 совпадений':'От одного совпадения';
  const oldRule=combo?'0–3 или 9–12 совпадений':'От двух совпадений';
  const prizeNote=zabava?'За 4 или 8 совпадений по модели возвращается стоимость билета.':combo?'В части тиражей за 4 и 8 совпадений приза не было.':'В актуальной модели одно совпадение даёт 15 ₽, два возвращают цену билета. В части тиражей за одно совпадение приза не было.';
  const groupName=i=>combo?i+' или '+(K-i):(K-i)+' из '+K;
  let currentTitle=gameTitle;
  function setDesign(value) {
    const crazy=value==='crazy',name=crazy?'crazy':'sweet';
    document.body.dataset.design=name;
    $('design').value=name;
    currentTitle=crazy?'Безумное комбо':gameTitle;
    const logo=document.querySelector('.game-logo');
    logo.src=crazy?'/stolotocombo-crazy-logo.png':'/stolotocombo-logo.png';
    logo.alt=currentTitle;
    document.title=currentTitle+' — Столото · FortuneCollector';
  }
  if(variant==='combo')setDesign(read('design')[0]);

  const methods={frequent:'Частые числа',rare:'Редкие числа',overdue:'С паузой'};
  const descriptions={
    frequent:'Выбраны '+K+' самых частых чисел за период метода.',
    rare:'Выбраны '+K+' самых редких чисел за период метода, в том числе не выпавшие.',
    overdue:'Берём '+K+' чисел с самыми длинными паузами в окне. Для чисел, которые не выпали ни разу, пауза равна размеру окна.'

  };
  const parts={numbers:'Числа',odd:'Нечётные',sums:'Суммы',repeats:'Повторы',adjacent:'Соседние пары',parity:'Чётность суммы'};
  const validSet=a=>Array.isArray(a)&&a.length===K&&a.every(k=>Number.isInteger(k)&&k>=1&&k<=N)&&new Set(a).size===K;
  const same=(a,b)=>a.join()===b.join();
  const digits=(nums,mark=[])=>`<div class="picks">${nums.map(x=>`<b class="${mark.includes(x)?'match':''}">${x}</b>`).join('')}</div>`;
  const sum=arr=>arr.reduce((a,b)=>a+b,0);
  const level=(k,d)=>isJackpot(k)?'Суперприз':isPrize(k,d)===null?'Категория неизвестна':isPrize(k,d)?'Приз':'Без приза';
  const ruleName=d=>categoryCount(d)===null?'Нет таблицы':categoryCount(d)===CATEGORIES?currentRule:oldRule;
  const chanceText=p=>p!=null&&p>0&&p<.0001?(100*p).toLocaleString('ru-RU',{maximumSignificantDigits:4})+'%':percent(p);
  const latest=()=>draws.at(-1);
  const validMethod=m=>typeof m==='string'&&Object.hasOwn(methods,m);
  let sets=read('sets').filter(validSet).map(normalize).slice(0,100);
  let journal=readJournal(x=>x&&validSet(x.numbers)&&validMethod(x.method)&&
    Number.isInteger(x.start)&&x.start>=1&&x.start<=1e7&&Number.isInteger(x.horizon)&&bounded(x.horizon,1,1000)&&
    Number.isInteger(x.window)&&bounded(x.window,1,10000)&&Number.isSafeInteger(x.created)&&x.created>0&&x.created<8640000000000000);
  let draws=[], index=new Map(), sample=[], stats=null;
  let tab='stats', part='numbers', metric='number_1', horizon=5, order='default', method='frequent', windowSize=50;
  let active=sets[0]?.slice()||[], page=0, query='', by='all', openRecord=null, openDraw=null, sortNumbers=false;
  let cachedTest=null, selectedGroup='prize', testMode='archive';
  let tickets=1,periods=1,factor=1,identical=false;
  const factorSelect=()=>combo?`<label class="inline">Множитель модели <select id="multiplier">${choice(MULTIPLIERS.map(v=>[v,'×'+v]),factor)}</select></label>`:'';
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
      const run=priceRuns(draws,1,period==='latest-price'?'price':'rules')[0];
      sample=draws.slice(-run.count);
    }else sample=filterDraws(draws);
    if(!sample.length){
      $('selection').textContent='Нет тиражей в этом диапазоне';
      $('content').innerHTML='<div class="panel empty"><h2>Нет данных за выбранный период</h2><button class="flow" data-action="reset">Показать весь архив</button></div>';return;
    }
    stats=analyze(sample,{horizon,numbers:tab==='sets'&&active.length===K?active:null});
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
    const tiles=stats.numbers.map(e=>`<button class="cell" aria-pressed="${selected.key===e.key}" data-event="${e.key}" title="${e.label} · ${e.hits} из ${stats.count} · пауза ${pauses(e)}"><b>${e.value}</b><span>${percent(e.frequency)}</span><i style="width:${100*e.frequency}%"></i></button>`).join('');
    const detail=`<section class="panel accent" id="detail"><div class="head"><h2>${selected.label}</h2><span class="tag">${n(selected.hits)} из ${n(selected.observations)}</span></div>
      <p class="quiet">${selected.lastId?`Последний раз в тираже № ${selected.lastId}`:'Нет совпадений в выбранном периоде'}</p>
      ${metrics([['Частота',percent(selected.frequency)],['Теория',chanceText(selected.p)],['Пауза сейчас',pauses(selected)],['Рекорд паузы',n(selected.record)]])}
      <div class="band"><small>Хотя бы раз за ${countText(horizon)}</small><div class="row"><strong>${chanceText(selected.chance)}</strong><button class="link compact push" data-tab="forecast">К прогнозу →</button></div></div></section>`;
    return `<div class="grid"><section class="panel"><div class="head"><h2>Частота чисел</h2><span class="tag">${K} из ${N} · теория ${percent(K/N)}</span></div>
      <div class="heat">${tiles}</div><p class="note">Выберите число, чтобы узнать, сколько тиражей оно пропустило. Длина полоски показывает частоту за выбранный период.</p></section>${detail}</div>
      <section class="panel"><div class="head"><h2>События и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['default','По порядку'],['hits','По частоте'],['current','По текущей паузе'],['record','По рекорду']],order)}</select></label></div>
      <div class="choices bleed">${buttons}</div>
      ${part==='adjacent'?'<p class="sub">Считаем пары чисел с разницей 1 независимо от порядка их выпадения. В наборе 8, 9, 10 две такие пары.</p>':''}
      ${part==='repeats'?`<p class="sub">Сравниваем только соседние тиражи без пропусков. Доступно пар — ${n(stats.transitions)}.</p>`:''}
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
      <label class="inline">История <select id="window-size">${choice([10,20,30,50,100,200,500].map(k=>[k,countText(k)]),windowSize)}</select></label></div>`;
    const record=pred.ready?`<div id="prediction">${digits(pred[method])}</div><p class="sub">${descriptions[method]} При равенстве сначала берём меньшие номера.</p>
      <div class="row">${replay?'<span class="muted">Для записи выберите период по последний тираж.</span>':'<button id="save-prediction" class="primary" data-action="save-prediction">Записать в журнал</button>'}
      <button data-action="forecast-set">Проверить набор</button></div>`:`<p class="notice flow">Есть ${countText(pred.available)} подряд. Уменьшите историю метода или расширьте период.</p>`;
    const archived=testMode==='archive';
    const scores=Object.entries(methods).map(([k,label])=>{
      const sc=model(test[k].distribution,factor),hist=test[k].historical;
      const hits=archived?hist.hits:sc.hits;
      const rate=archived&&hist.unknownCategories?null:hits/sc.tested;
      const costs=archived?hist:sc;
      return `<tr class="${k===method?'active':''}"><td><button class="link" data-method="${k}">${label}</button></td><td>${archived&&hist.unknownCategories?'≥ ':''}${n(hits)}</td><td>${percent(rate)}</td><td>${n(sc.jackpots)}</td><td>${n(sc.average)}</td><td>${money(costs.cost)}</td><td>${money(archived?hist.won:sc.payout)}${archived&&hist.missingPayouts?`<small class="quiet">Известно ${money(hist.knownWon)} · без суммы ${hist.missingPayouts}</small>`:''}</td><td>${money(costs.net)}</td></tr>`;
    }).join('');
    const groups=[['prize',currentRule,PRIZE_P],...(zabava?[]:[['previous',oldRule,PREVIOUS_P]]),['jackpot','Суперприз · '+jackpotName,JACKPOT_P],
      ...HIT_WAYS.map((w,k)=>[String(k),`Ровно ${k} из ${K}`,w/TOTAL])];
    const expected=archived?test.expectedHistorical:test.frequent.expected;

    const p=groups.find(g=>g[0]===selectedGroup)[2];
    return `<div class="grid"><section class="panel"><div class="head"><h2>${replay?'Исторический расчёт':'Прогноз'} ${target}</h2></div>${choices}${record}</section>
    <section class="panel accent"><div class="super">Один билет · ${K} из ${N}</div><div class="hero">${percent(PRIZE_P)}</div><p class="muted">Шанс на выплату · ${currentRule.toLowerCase()}</p>
    <div class="band flow">Суперприз · ${jackpotName.toLowerCase()}<br><strong>1 из ${n(Math.round(1/JACKPOT_P))}</strong></div><p class="note">${prizeNote} ${zabava?'Вы сами выбираете 12 чисел.':'Числа в билете заданы заранее.'} Сравнение методов не повышает шансы.</p></section></div>

    <section class="panel"><div class="head"><h2>Шанс хотя бы один раз за серию</h2><select id="probability" aria-label="Событие">${choice(groups,selectedGroup)}</select></div>
    ${horizons(p,horizon,chanceText)}</section>
    <section class="panel"><div class="head"><h2>Проверка на архиве</h2><span id="test-count" class="tag" data-count="${test.tested}">${countText(test.tested)}</span></div>
    ${test.tested?`<p class="sub">Цели № ${test.firstId}–${test.lastId}. Перед каждой целью брались только предыдущие ${countText(windowSize)} подряд. ${expected===null?'Для части тиражей неизвестны призовые категории.':`По теории в среднем ожидалось ${n(expected)} призовых исходов.`}</p>
    <div class="row finance-controls"><label class="inline">Условия <select id="test-mode">${choice([['archive','Цены и призы тиражей ×1'],['model','Один тариф для сравнения']],testMode)}</select></label>${archived?'':factorSelect()}</div>

    ${table(['Метод','Призовых','Доля',jackpotName,'В среднем угадано','Расход','Выплаты','Итог'],scores,'id="backtest"')}
    <p class="note">${archived?'Учитываем цену и призовые категории каждого тиража. Прочерк означает, что опубликованы не все суммы. Знак ≥ показывает нижнюю границу при неизвестной категории.':`Модель по тиражу № ${sampleId}. Билет ×${factor} за ${money(PRICE*factor)}. При суперпризе итог неизвестен.`} Для каждой цели набор пересчитывается заново. В журнале один набор фиксируется на всю серию.</p>`:'<p>Для проверки нужна непрерывная история и ещё один тираж после неё.</p>'}</section>`;
  }

  function savePrediction(){
    const pred=forecast(sample,windowSize);
    if(!pred.ready||latest().id!==stats.lastId)return;
    const row={start:stats.lastId+1,horizon,method,window:windowSize,numbers:pred[method],created:Date.now()};
    const existing=journal.find(x=>x.start===row.start&&x.horizon===horizon&&x.method===method&&x.window===windowSize&&same(x.numbers,row.numbers));
    if(existing){openRecord=null;changeTab('log');message('Этот прогноз уже записан. Исходная дата сохранена.');return;}
    const next=[row,...journal];
    if(!persist('journal',next))return;
    journal=next;openRecord=null;changeTab('log');message('Набор зафиксирован. Нажмите на номера тиражей, чтобы увидеть ход проверки.');
  }
  function journalView(){
    const rows=journal.map((x,i)=>{
      const expanded=x===openRecord;
      let known=0,prizes=0,jackpots=0,unknown=0,late=0,info='';
      for(let id=x.start;id<x.start+x.horizon;id++){
        const d=index.get(id);
        const early=d&&Date.parse(`${d.date}T${d.time}+03:00`)<=x.created;
        const k=d&&!early?matches(x.numbers,d.numbers):null;
        if(early)late++;
        if(k!==null){known++;if(isPrize(k,d))prizes++;if(isPrize(k,d)===null)unknown++;if(isJackpot(k))jackpots++;}
        if(expanded){
          const label=!d?(latest()?.id>=id?'Пропуск':'Ожидание'):early?'До записи':level(k,d);
          info+=`<tr><td>№ ${id}</td><td>${d?pretty(d.date)+' · '+d.time:'—'}</td><td>${d?digits(d.numbers,x.numbers):'—'}</td><td>${n(k)}</td><td>${label}</td></tr>`;
        }
      }
      const done=known+late===x.horizon;
      const label=done?(known?'Завершён':'Вне проверки'):latest()?.id>=x.start+x.horizon-1?'Пропуски':known||late?'Идёт проверка':'Ожидание';
      const extra=expanded?`<tr><td colspan="7"><div class="series">${table(['Тираж','Время, МСК','Результат','Угадано','Статус'],info)}</div></td></tr>`:'';
      return `<tr><td><button class="link" data-record="${i}" aria-expanded="${expanded}">${expanded?'▾':'▸'} ${x.start}${x.horizon>1?'–'+(x.start+x.horizon-1):''}</button><small class="quiet">${formatClock(x.created)}</small></td>
        <td>${methods[x.method]}<small class="quiet">История ${x.window}</small></td><td><button class="link" data-journal-set="${i}" title="Открыть в моих наборах">${x.numbers.join(' ')}</button></td>
        <td>${known} из ${x.horizon}${late?`<small class="quiet">Исключено ${late}</small>`:''}</td><td>${known?(unknown?'≥ ':'')+prizes:'—'}</td><td>${known?jackpots:'—'}</td><td><span class="tag ${prizes?'ok':''}">${label}</span></td></tr>${extra}`;
    }).join('');
    return `<section class="panel"><div class="head"><h2>Журнал прогнозов</h2><button class="primary" data-tab="forecast">К прогнозу</button></div>
    ${rows?table(['Тиражи · запись, МСК','Метод','Набор','Проверено','Призовых',jackpotName,'Статус'],rows,'id="journal"'):'<p class="empty">Выберите метод на вкладке «Прогноз» и нажмите «Записать в журнал».</p>'}
    <p class="note">Нажмите на диапазон тиражей для подробной проверки. Выделены совпавшие числа. Учитываются только результаты с временем розыгрыша позже записи. Пропущенные тиражи остаются без оценки до загрузки.</p></section>`;
  }
  function drawRandom(){
    const bag=fields.slice();
    for(let i=0;i<K;i++){
      const span=N-i;
      const bytes=new Uint8Array(1);
      do {crypto.getRandomValues(bytes);} while(bytes[0]>=256-256%span);
      const j=i+(bytes[0]%span);
      [bag[i],bag[j]]=[bag[j],bag[i]];
    }
    return normalize(bag.slice(0,K));
  }
  function selectSet(numbers) {
    active=normalize(numbers);by='all';page=0;changeTab('sets');
  }
  function saveSet(){
    if(!validSet(active)||sets.some(s=>same(s,active)))return;
    if(sets.length>=100){message('Можно сохранить до 100 наборов. Удалите один из ранее сохранённых.',true);return;}
    const next=[active.slice(),...sets];
    if(!persist('sets',next))return;
    sets=next;render();message('Набор сохранён на этом компьютере.');
  }
  function systemView(){
    const result=ticketSeries(tickets,periods,factor,identical);
    return `<section class="panel system" id="system-summary" data-lines="${result.lines}" data-cost="${result.cost}">
      <div class="head"><h2>Стоимость и шансы серии</h2><span class="tag">Билет · ${money(PRICE*factor)}</span></div>
      <div class="row"><label class="inline">Билетов на тираж <input id="ticket-count" type="number" min="1" max="${maxTickets}" value="${tickets}"></label>
      <label class="inline">Тиражей <input id="draw-count" type="number" min="1" max="${maxDraws}" value="${periods}"></label>
      ${factorSelect()}
      <label class="inline">Комбинации <select id="ticket-mode">${choice([['random','Случайные'],['same','Копии одного билета']],identical?'same':'random')}</select></label></div>
      <div class="metrics"><div><small>Билетов за серию</small><b id="system-lines">${n(result.lines)}</b></div>
      <div><small>Стоимость серии</small><b>${money(result.cost)}</b></div>
      <div><small>Хотя бы один приз</small><b>${chanceText(result.prize)}</b></div>
      <div><small>Хотя бы один суперприз</small><b>${chanceText(result.jackpot)}</b></div></div>
      <p class="note">Теоретическая модель по тарифу № ${sampleId}. ${zabava?'Цена в продаже может меняться. Последняя цена в архиве — '+money(latest().price)+'. ':''}${identical?'У копий одного набора в одном тираже исход общий. Вероятность зависит только от числа тиражей.':'Считаем, что у каждого билета в каждом тираже новая случайная комбинация, независимая от других. Для известных пересекающихся наборов шансы могут отличаться.'} ${combo?'Множитель меняет цену и обычные выплаты в модели. На вероятность он не влияет. ':''}Расчёт не учитывает ограничения продажи и не означает, что такая серия доступна для покупки.</p>
    </section>`;
  }

  function setsView(){
    const ready=active.length===K;
    const saved=sets.some(s=>same(s,active));
    const picks=fields.map(k=>`<button data-pick="${k}" aria-pressed="${active.includes(k)}" ${ready&&!active.includes(k)?'disabled':''}>${k}</button>`).join('');
    let financial=`<p class="sub">Отметьте ${K} разных чисел или выберите готовый набор. Здесь появятся выплаты и стоимость участия по каждому тиражу.</p>`;
    let distribution='';
    if(ready){
      const sc=model(stats.saved.score.distribution,factor);
      const hist=historical(sample,active);
      const note=hist.missingPayouts||hist.missingPrices?`Не хватает цен для ${hist.missingPrices} тиражей и подтверждений выплат для ${hist.missingPayouts} исходов. Известные расходы — ${money(hist.knownCost)}, выплаты — ${money(hist.knownWon)}. Итог по неполным данным не определён.`:'Расчёт использует опубликованные суммы на одного победителя. При ином числе победителей выплата могла бы измениться.';
      financial=`<div class="row"><span class="tag">${hist.unknownCategories?'≥ ':''}${n(hist.hits)} призовых из ${n(stats.count)}</span><span class="tag">${n(sc.jackpots)} суперпризов</span></div>
        ${metrics([['Расход',money(hist.cost)],['Выплаты',money(hist.won)],['Итог',money(hist.net)],['Доля призовых',percent(hist.unknownCategories?null:hist.hits/stats.count)]])}
        <p class="note">${note}</p><div class="band flow">Модель № ${sampleId} · ${money(PRICE*factor)} × 1 билет <strong>${money(sc.net)}</strong></div>
        <p class="note">Призовые совпадения в модели — ${currentRule.toLowerCase()}. Расход ${money(sc.cost)}, выплата ${money(sc.payout)}. Если выпал суперприз, точная сумма в этой модели неизвестна.</p>`;
      const rows=stats.saved.distribution.map(e=>`<tr class="${e.hits&&PAYOUTS[e.value]!==0?'active':''}"><td>${e.value}</td><td>${e.hits}</td><td>${percent(e.frequency)}</td><td>${chanceText(e.p)}</td><td>${pauses(e)}</td><td>${n(e.record)}</td><td>${PAYOUTS[e.value]===null?'Суперприз':money(PAYOUTS[e.value]*factor)}</td></tr>`).join('');
      distribution=`<section class="panel"><div class="head"><h2>Совпадения с набором</h2><button data-action="show-hits" class="compact">Призовые тиражи →</button></div>
      ${table(['Угадано','Тиражей','Частота','Теория','Пауза','Рекорд',`Модель ×${factor}`],rows,'id="distribution"')}
      <p class="note">За ${countText(horizon)} шанс хотя бы раз получить приз по модели — ${percent(stats.saved.prize.chance)}, суперприза — ${chanceText(stats.saved.jackpot.chance)}. Расчёты до налогов, без акций.</p></section>`;
    }
    const savedRows=sets.map((s,i)=>`<tr class="${same(s,active)?'active':''}"><td><button class="link" data-saved="${i}">${s.join(' ')}</button></td><td>${sum(s)}</td><td>${s.filter(n=>n%2).length}</td><td><button class="link danger" data-remove="${i}">Удалить</button></td></tr>`).join('');
    return `<div class="grid equal"><section class="panel"><div class="head"><h2>Мой набор</h2><span id="pick-count" class="tag">${active.length} из ${K}</span></div>
      <div class="pick-grid">${picks}</div>
      <div class="choices flow"><button class="primary" data-action="save-set" ${!ready||saved?'disabled':''}>${saved?'Сохранено':'Сохранить'}</button>
      <button data-action="random">Случайный</button>${combo?`<button data-action="complement" ${ready?'':'disabled'}>Обратный набор</button>`:''}<button data-action="clear-set">Очистить</button></div>
      <p class="note">${ready?'Чтобы заменить число, снимите с него выделение. Совпадения по тиражам доступны в архиве.':`Отметьте ${K} из ${N} чисел, чтобы проверить готовый билет или условный набор.`} ${combo?'Обратный набор содержит остальные 12 чисел. Он даёт ту же призовую категорию в каждом тираже.':''}</p>
      </section><section class="panel accent"><div class="head"><h2>Цены и выплаты архива ×1</h2></div>${financial}</section></div>
      <section class="panel"><div class="head"><h2>Сохранённые наборы</h2><span class="tag">${sets.length} из 100</span></div>
      ${savedRows?table(['Набор','Сумма','Нечётных','Действие'],savedRows,'id="saved-sets"'):'<p class="sub">Сохраните набор, чтобы быстро открыть его при следующем запуске.</p>'}</section>${systemView()}${ready&&compare?compare(active,sets,periods,factor):''}${distribution}`;
  }
  function priceRuns(rows,limit,mode='both'){
    const spans=[];
    for(let i=rows.length-1;i>=0;i--){
      const row=rows[i], span=spans.at(-1), min=categoryCount(row);
      if(span && (mode==='rules'||span.price===row.price) && (mode==='price'||span.min===min) && row.id===span.start-1){
        span.start=row.id;span.count++;
      }else{
        if(spans.length>=limit)break;
        spans.push({start:row.id,end:row.id,price:row.price,min,count:1});
      }
    }
    return spans;
  }
  function priceHistory(){
    const spans=priceRuns(sample,4);
    const items=spans.map(s=>`<button class="price-span" data-price-start="${s.start}" data-price-end="${s.end}">
      <strong>${money(s.price)}</strong><span>${s.min?s.min+' кат.':'Нет таблицы'}</span>
      <small>№ ${s.start}${s.end!==s.start?'–'+s.end:''} · ${countText(s.count)}</small></button>`).join('');
    return `<section class="panel prices"><div class="head"><h2>Цена и призовые категории</h2><span class="tag">За выбранный период</span></div>
      <div class="price-grid">${items}</div>
      <p class="note">Последние периоды с одной ценой и одинаковым числом категорий до применения поиска. Нажмите на период, чтобы выбрать эти тиражи. Выплаты внутри периода могли меняться.</p></section>`;
  }
  function archiveView(){
    const chosen=validSet(active);
    const recent=[...sample].reverse();
    const text=query.trim().replace(/^№\s*/,'');
    const required=text?text.split(/[,\s;]+/).filter(Boolean).map(Number):[];
    const byId=required.length===1&&(required[0]>N||query.trim().startsWith('№'));
    const filtered=recent.filter(d=>{
      if(text&&!(byId?d.id===required[0]:required.length&&required.every(k=>d.numbers.includes(k))))return false;
      if(by==='all'||!chosen)return true;
      const k=matches(active,d.numbers);return by==='prize'?isPrize(k,d):k===Number(by);
    });
    const pages=Math.max(1,Math.ceil(filtered.length/40));page=Math.min(pages-1,Math.max(0,page));
    const rows=filtered.slice(page*40,(page+1)*40).map(d=>{
      const k=chosen?matches(active,d.numbers):null;
      const amount=k===null?null:drawPayout(k,d);
      const source=sortNumbers?normalize(d.numbers):d.numbers;
      const expanded=openDraw===d.id;
      const info=expanded?`<tr><td colspan="7"><div class="row"><b>${ruleName(d)}</b>${(d.payouts||[]).map((v,i)=>`<span class="tag">${groupName(i)} · ${money(v||null)}</span>`).join('')}<button class="compact" data-draw-set="${d.id}">В мои наборы</button></div></td></tr>`:'';
      return `<tr data-draw-id="${d.id}"><td><button class="link" aria-expanded="${expanded}" data-draw="${d.id}">${expanded?'▾':'▸'} № ${d.id}</button></td><td>${pretty(d.date)}<small class="quiet">${d.time}</small></td>
      <td>${digits(source,active)}</td><td>${sum(d.numbers)}</td><td>${money(d.price)}</td><td>${n(k)}</td><td>${money(amount)}</td></tr>${info}`;
    }).join('');
    const options=[['all','Все тиражи'],['prize','Только призовые'],...HIT_WAYS.map((_,k)=>[String(k),`Угадано · ${k}`])];
    return `<section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag">${n(filtered.length)} из ${n(sample.length)}</span></div>
    <div class="row"><input id="search" type="search" aria-label="Номер тиража или числа" value="${escapeHtml(query)}" placeholder="№ тиража или числа через пробел" maxlength="80">
    <select id="type" aria-label="Совпадения" ${chosen?'':'disabled'}>${choice(options,by)}</select>
    <button class="compact" data-action="clear-query">Сбросить</button>
    <label class="inline"><input type="checkbox" id="sort-numbers" ${sortNumbers?'checked':''}>По возрастанию</label></div>
    <p class="sub">${chosen?`Мой набор · ${active.join(' ')}. Совпадения выделены цветом.`:`Для подсчёта совпадений выберите ${K} чисел на вкладке «Мои наборы».`} Время московское.</p>
    ${rows?table(['Тираж','Дата','Выпавшие числа','Сумма','Цена','Угадано','Выплата'],rows,'id="archive-rows"'):'<p class="empty">Нет подходящих тиражей. Проверьте период и условия поиска.</p>'}
    <div class="pagination row"><button data-page="-1" ${page?'':'disabled'}>← Новее</button><span>${page+1} из ${pages}</span><button data-page="1" ${page+1<pages?'':'disabled'}>Старше →</button></div>
    <p class="note">Нажмите на номер для просмотра выплат. Прочерк в призовой категории означает, что сумма не опубликована. По умолчанию числа идут в порядке выпадения.</p></section>${priceHistory()}`;
  }

  function help(){
    const source='https://www.lotonews.ru/draws/archive/'+code;
    const start=zabava?'№ 181086 от 5 августа 2026 года':combo?'№ 12707 от 22 октября 2025 года':'№ 418 от 18 марта 2024 года';
    return `<section class="panel"><div class="head"><h2>Как работает «${currentTitle}»</h2></div>
    ${zabava?'<p class="note">«Забава от Русского лото» и «Всё или ничего» используют одни тиражи. Архив и автообновление общие. Сохранённые наборы, тема и журнал у каждой игры свои.</p>':combo?'<p class="note">«Остатки сладки» и «Безумное комбо» — два оформления одного розыгрыша. При переключении сохраняются архив, наборы и журнал.</p>':''}
    <div class="steps">
    <div><h3>${zabava?'Выбор чисел':'Готовые билеты'}</h3><p>${zabava?'Выберите 12 разных чисел от 1 до 24.':`В билете уже указаны ${K} разных чисел от 1 до ${N}.`} Порядок внутри билета не важен. В «Моих наборах» можно отметить числа с билета или проверить условную комбинацию. ${combo?'Суперприз дают за 12 совпадений или ни одного. Для обратного набора число совпадений равно 12 минус результат исходного. Сумма приза у них одинакова.':'Суперприз дают за все шесть совпадений. В текущей модели приз за одно число меньше цены билета, за два — равен цене билета.'}</p></div>
    <div><h3>Призовые категории</h3><p>${currentRule} при ${CATEGORIES} категориях. ${zabava?'Результаты с 5 по 7 совпадений не дают приза.':`${oldRule} при ${CATEGORIES-1}.`} В архиве нажмите на номер тиража, чтобы увидеть его таблицу выплат. В «Анализе» можно выбрать период с последней смены цены или числа категорий. Суммы выплат внутри такого периода могли меняться.</p></div>
    <div><h3>Архив и интервалы</h3><p>В стартовой базе тиражи с ${start}. Время московское. Источник завершённых тиражей — <a target="_blank" rel="noopener noreferrer" href="${source}">архив «Лотоновостей»</a>. Диапазон сумм от ${SUM_MIN} до ${SUM_MAX}. Для рекорда и средней паузы учитываем только завершённые промежутки без пропущенных тиражей. Знак ≥ обозначает нижнюю границу.</p></div>
    <div><h3>Прогноз и журнал</h3><p>Проверяем каждый метод на выбранной истории. Перед очередной целью берём только предыдущие 10–500 последовательных тиражей. В журнале один прогноз фиксируется на всю серию. Учитываем результаты, время которых позже записи по часам компьютера. Частоты в архиве не меняют будущих шансов.</p></div>
    <div><h3>Вероятности и серия</h3><p>Всего ${n(TOTAL)} равновероятных комбинаций. Для k совпадений подходит C(${K}, k) × C(${N-K}, ${K} − k) вариантов. При вероятности p шанс события хотя бы раз за t независимых испытаний равен 1 − (1 − p)ᵗ. Копии одной комбинации в одном тираже считаются одним испытанием. ${combo?'То же верно для пары прямого и обратного наборов при расчёте шансов на приз.':''}</p></div>
    <div><h3>Два способа расчёта</h3><p>Для сравнения методов в модели используется тариф <a target="_blank" rel="noopener noreferrer" href="${source}/${sampleId}">тиража № ${sampleId}</a>, билет за ${money(PRICE)}. ${combo?'В модели множитель меняет цену и обычные выплаты. ':''}Суперприз заранее неизвестен. Для архивного расчёта берём цену и опубликованную выплату на одного победителя при ×1. Если сумма не подтверждена, итог неизвестен. При другом числе победителей выплата могла бы измениться. Суммы до налогов, без акций.</p></div>
    </div></section><section class="panel"><div class="head"><h2>Шансы одного билета</h2><span class="tag">${K} из ${N}</span></div>
    ${table(['Угадано','Вариантов','Модель ×1','Вероятность'],HIT_WAYS.map((w,k)=>`<tr><td>${k}</td><td>${n(w)}</td><td>${isJackpot(k)?'Суперприз':money(PAYOUTS[k])}</td><td>${chanceText(w/TOTAL)}</td></tr>`).join(''))}
    <p class="note">Покупки билетов в приложении нет. Условия и выплаты проверяйте для конкретного тиража.</p></section>`;
  }

  document.addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if(!btn||btn.disabled)return;
    const k=btn.dataset;
    if(k.tab)return changeTab(k.tab);
    if(k.event){
      if(k.event.startsWith('number_'))part='numbers';
      metric=k.event;render();
      if(!btn.classList.contains('cell')||$('detail').getBoundingClientRect().top>window.innerHeight)$('detail').scrollIntoView({block:'nearest'});
      return;
    }
    if(k.group){part=k.group;metric=events()[0].key;render();return;}
    if(k.method){method=k.method;render();window.scrollTo(0,0);return;}
    if(k.pick){
      const value=Number(k.pick);
      if(active.includes(value))active=active.filter(x=>x!==value);
      else if(active.length<K)active=[...active,value].sort((a,b)=>a-b);
      by='all';message('');render();document.querySelector(`[data-pick="${value}"]`)?.focus({preventScroll:true});return;
    }
    if(k.record!==undefined){const row=journal[+k.record];openRecord=openRecord===row?null:row;render();return;}
    if(k.journalSet!==undefined)return selectSet(journal[+k.journalSet].numbers);
    if(k.saved!==undefined)return selectSet(sets[+k.saved]);
    if(k.remove!==undefined){
      const next=sets.filter((_,i)=>i!==+k.remove);
      if(persist('sets',next)){sets=next;render();message('Набор удалён из сохранённых.');}
      return;
    }
    if(k.priceStart){
      $('period').value='ids';initRange(draws);
      $('from').value=k.priceStart;$('to').value=k.priceEnd;
      query='';by='all';page=0;openDraw=null;
      render();$('period').focus({preventScroll:true});return;
    }
    if(k.draw){openDraw=openDraw===+k.draw?null:+k.draw;render();return;}
    if(k.drawSet)return selectSet(index.get(+k.drawSet).numbers);
    if(k.page){page+=+k.page;render();window.scrollTo(0,0);return;}
    switch(k.action){
      case 'reset':$('period').value='all';page=0;render();break;
      case 'save-prediction':verifyForecast(savePrediction);break;
      case 'forecast-set':selectSet(forecast(sample,windowSize)[method]);break;
      case 'save-set':saveSet();break;
      case 'random':selectSet(drawRandom());break;
      case 'complement':if(combo&&validSet(active))selectSet(complement(active));break;
      case 'clear-set':active=[];by='all';message('');render();break;
      case 'show-hits':by='prize';page=0;query='';changeTab('archive');break;
      case 'clear-query':query='';by='all';page=0;openDraw=null;render();break;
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
      case 'method':method=el.value;break;
      case 'probability':selectedGroup=el.value;break;
      case 'ticket-count':if(bounded(el.value,1,maxTickets))tickets=+el.value;break;
      case 'draw-count':if(bounded(el.value,1,maxDraws))periods=+el.value;break;
      case 'multiplier':factor=+el.value;break;
      case 'ticket-mode':identical=el.value==='same';break;
      case 'design':setDesign(el.value);if(!persist('design',[el.value]))return;break;

      case 'test-mode':testMode=el.value;break;
      case 'type':by=el.value;page=0;break;
      case 'sort-numbers':sortNumbers=el.checked;break;
      default:return;
    }
    message('');render();$(el.id)?.focus({preventScroll:true});
  });
  bindHorizon(()=>horizon,value=>{horizon=value;message('');render();});
  const verifyForecast=startArchive('stoloto'+variant,(rows,checked,changed)=>{
    if(!changed)return;
    draws=rows;index=new Map(rows.map(d=>[d.id,d]));cachedTest=null;
    render();
  });
  // A tray selection must not discard a draft or change the stored manual preference.
  if(variant==='combo')return value=>{
    if(value!=='sweet'&&value!=='crazy')return false;
    if(document.body.dataset.design!==value){
      setDesign(value);
      if(tab==='help')render();
    }
    return true;
  };
}
