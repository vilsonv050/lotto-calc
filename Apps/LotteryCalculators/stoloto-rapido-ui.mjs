import { $, money, n, percent, pretty, seriesPercent, pauses, bounded, escapeHtml,
  table, choice, countText, metrics, message, formatClock, horizons, storage,
  bindHorizon,startArchive, initRange, filterDraws } from './stoloto-common.mjs';
// Shared presentation for the two releases with separate tariffs and local storage.
export function mountRapido({variant,gameTitle,boundary,oldArchive},math) {
  const { analyze, forecast, backtest, systemTicket, normalize, LABELS, matches, historical,
    PRIZE_P, JACKPOT_P, PRICE, PAYOUTS, TOTAL, HIT_WAYS } = math;
  const unknownNote=PAYOUTS[1]===null?'Сумма за 8+0 по этому тарифу не подтверждена. Если есть такое совпадение, итог модели не рассчитывается.':'';

  const {readSets,persist,readJournal}=storage('fc.stoloto.rapido.'+variant+'.v1.');
  const fields=Array.from({length:20},(_,i)=>i+1);
  const seconds=[1,2,3,4];
  const methods={frequent:'Частые числа',rare:'Редкие числа',overdue:'Длинные паузы'};
  const descriptions={
    frequent:'В каждом поле взяты самые частые числа за выбранную историю.',
    rare:'В каждом поле взяты самые редкие числа, включая те, что не выпадали.',
    overdue:'В каждом поле выбраны числа с самой длинной текущей паузой в пределах истории метода.'
  };
  const parts={numbers:'Поле 1',bonuses:'Поле 2',odd:'Нечётные',sums:'Суммы',repeats:'Повторы в поле 1',bonusRepeats:'Повторы в поле 2',parity:'Чётность'};
  const empty=()=>({numbers:[],bonus:null});
  const validSet=x=>x&&Array.isArray(x.numbers)&&x.numbers.length===8&&x.numbers.every(k=>Number.isInteger(k)&&k>=1&&k<=20)&&new Set(x.numbers).size===8&&seconds.includes(x.bonus);
  const same=(a,b)=>a.bonus===b.bonus&&a.numbers.join()===b.numbers.join();
  const digits=(x,mark=empty())=>`<div class="picks">${x.numbers.map(v=>`<b class="${mark.numbers.includes(v)?'match':''}">${v}</b>`).join('')}<b class="bonus${mark.bonus===x.bonus?' match':''}" title="Второе поле">${x.bonus}</b></div>`;
  const combo=x=>`${x.numbers.join(' ')} <strong>+ ${x.bonus}</strong>`;
  const sum=arr=>arr.reduce((a,b)=>a+b,0);
  const winner=k=>k>=0&&k<9;
  const level=k=>k===0?'Суперприз':winner(k)?'Приз':'Без приза';
  const chanceText=p=>p!=null&&p>0&&p<.0001?(100*p).toLocaleString('ru-RU',{maximumSignificantDigits:4})+'%':percent(p);
  const latest=()=>draws.at(-1);
  const validMethod=m=>typeof m==='string'&&Object.hasOwn(methods,m);
  let sets=readSets(validSet).map(normalize);
  let journal=readJournal(x=>x&&validSet(x)&&validMethod(x.method)&&
    Number.isInteger(x.start)&&x.start>=1&&x.start<=1e7&&Number.isInteger(x.horizon)&&bounded(x.horizon,1,1000)&&
    Number.isInteger(x.window)&&bounded(x.window,1,10000)&&Number.isSafeInteger(x.created)&&x.created>0&&x.created<8640000000000000);
  let draws=[], index=new Map(), sample=[], stats=null;
  let tab='stats', part='numbers', metric='number_1', horizon=5, order='default', method='frequent', windowSize=50;
  let active=sets.length?normalize(sets[0]):empty(),field2=0, page=0, query='', by='all', openRecord=null, openDraw=null, sortNumbers=false;
  let systemMain=8, systemBonus=1;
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
    if(period==='latest-price'){
      $('ranges').hidden=true;
      const span=priceRuns(draws,1)[0];
      sample=draws.slice(-span.count);
    } else if(period==='previous'||period==='current'){
      $('ranges').hidden=true;
      sample=draws.filter(d=>period==='current'?d.id>boundary:d.id<=boundary);
    } else sample=filterDraws(draws);
    if(!sample.length){
      $('selection').textContent='Нет тиражей в этом диапазоне';
      $('content').innerHTML='<div class="panel empty"><h2>Нет данных за выбранный период</h2><button class="flow" data-action="reset">Показать весь архив</button></div>';return;
    }
    stats=analyze(sample,{horizon,ticket:tab==='sets'&&validSet(active)?active:null});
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
    const rows=sorted.map(e=>`<tr class="${e.key===selected.key?'active':''}"><td><button class="link" data-event="${e.key}">${e.label}</button></td><td>${e.hits}</td><td>${percent(e.frequency)}</td><td>${chanceText(e.p)}</td><td>${pauses(e)}</td><td>${n(e.average)}</td><td>${n(e.record)}</td><td class="amount">${seriesPercent(e.p,horizon,chanceText)}</td></tr>`).join('');
    const tiles=items=>items.map(e=>`<button class="cell" aria-pressed="${selected.key===e.key}" data-event="${e.key}" title="${e.label} · ${e.hits} из ${stats.count} · пауза ${pauses(e)}"><b>${e.value}</b><span>${percent(e.frequency)}</span><i style="width:${100*e.frequency}%"></i></button>`).join('');
    const detail=`<section class="panel accent" id="detail"><div class="head"><h2>${selected.label}</h2><span class="tag">${n(selected.hits)} из ${n(selected.observations)}</span></div>
      <p class="quiet">${selected.lastId?`Последний раз в тираже № ${selected.lastId}`:'Нет совпадений в выбранном периоде'}</p>
      ${metrics([['Частота',percent(selected.frequency)],['Теория',chanceText(selected.p)],['Пауза сейчас',pauses(selected)],['Рекорд паузы',n(selected.record)]])}
      <p class="note">Выберите число в любом поле. Под числом указана частота за выбранный период. Теоретический шанс от неё не зависит.</p>
      <div class="band"><small>Хотя бы раз за ${countText(horizon)}</small><div class="row"><strong>${seriesPercent(selected.p,horizon,chanceText)}</strong><button class="link compact push" data-tab="forecast">К прогнозу →</button></div></div></section>`;
    return `<div class="grid"><section class="panel"><div class="head"><h2>Поле 1 · частота чисел</h2><span class="tag">8 из 20 · 40%</span></div>
      <div class="heat">${tiles(stats.numbers)}</div>
      <div class="field-two"><div class="head"><h2>Поле 2</h2><span class="tag">1 из 4 · 25%</span></div>
      <div class="heat">${tiles(stats.bonuses)}</div></div></section>${detail}</div>
      <section class="panel"><div class="head"><h2>События и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['default','По порядку'],['hits','По частоте'],['current','По текущей паузе'],['record','По рекорду']],order)}</select></label></div>
      <div class="choices bleed">${buttons}</div>
      ${['repeats','bonusRepeats'].includes(part)?`<p class="sub">Сравниваем только соседние тиражи без пропусков. Доступно пар — ${n(stats.transitions)}.</p>`:''}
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
    const record=pred.ready?`<div id="forecast-label">Поле 1 · восемь чисел &nbsp; / &nbsp; Поле 2 · одно число</div><div id="prediction">${digits(pred[method])}</div><p class="sub">${descriptions[method]} При равенстве выбираем меньший номер.</p>
      <div class="row">${replay?'<span class="muted">Для записи выберите период по последний тираж.</span>':'<button id="save-prediction" class="primary" data-action="save-prediction">Записать в журнал</button>'}
      <button data-action="forecast-set">Проверить набор</button></div>`:`<p class="notice flow">Есть ${countText(pred.available)} подряд. Уменьшите историю метода или расширьте период.</p>`;
    const scores=Object.entries(methods).map(([k,label])=>{
      const sc=test[k];return `<tr class="${k===method?'active':''}"><td><button class="link" data-method="${k}">${label}</button></td><td>${n(sc.hits)}</td><td>${percent(sc.rate)}</td><td>${n(sc.jackpots)}</td><td>${n(sc.average)}</td><td>${n(sc.bonusHits)}</td><td>${money(sc.cost)}</td><td>${money(sc.payout)}</td><td>${money(sc.net)}</td></tr>`;
    }).join('');
    const groups=[['prize','Любая призовая категория',PRIZE_P],['jackpot','Суперприз · 8+1',JACKPOT_P],
      ...HIT_WAYS.map((w,k)=>[String(k),`Совпадения · ${LABELS[k]}`,w/TOTAL])];
    const p=groups.find(g=>g[0]===selectedGroup)[2];
    return `<div class="grid"><section class="panel"><div class="head"><h2>${replay?'Исторический расчёт':'Прогноз'} ${target}</h2></div>${choices}${record}</section>
    <section class="panel accent"><div class="super">Классика · один набор 8 + 1</div><div class="hero">${percent(PRIZE_P)}</div><p class="muted">Шанс на выплату за один тираж</p>
    <div class="band flow">Суперприз за 8+1 совпадений<br><strong>1 из ${n(TOTAL)}</strong></div><p class="note">В модели ×1 минимальная выплата — ${money(PAYOUTS[8])}. Прошлые тиражи не меняют будущие вероятности.</p></section></div>
    <section class="panel"><div class="head"><h2>Шанс хотя бы один раз за серию</h2><select id="probability" aria-label="Событие">${choice(groups,selectedGroup)}</select></div>
    ${horizons(p,horizon,chanceText)}</section>
    <section class="panel"><div class="head"><h2>Проверка на архиве</h2><span id="test-count" class="tag" data-count="${test.tested}">${countText(test.tested)}</span></div>
    ${test.tested?`<p class="sub">Цели № ${test.firstId}–${test.lastId}. Перед каждой целью брались только предыдущие ${countText(windowSize)} подряд. Теоретически ожидалось ${n(test.frequent.expected)} призовых исходов.</p>
    ${table(['Метод','Призовых','Доля','8+1','В среднем из 8','Угадано поле 2','Расход','Выплаты','Итог'],scores,'id="backtest"')}
    <p class="note">Каждый метод пересчитывается перед следующим тиражом. Модель «Классика» ×1 по ${PRICE} ₽ за один набор. При суперпризе итог остаётся неизвестным. ${unknownNote} В журнале один прогноз фиксируется на всю серию.</p>`:'<p>Для проверки нужна непрерывная история и ещё один тираж после неё.</p>'}</section>`;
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
        const k=d&&!early?matches(x,d).index:null;
        if(early)late++;
        if(k!==null){known++;if(winner(k))prizes++;if(k===0)jackpots++;}
        if(expanded){
          const label=!d?(latest()?.id>=id?'Пропуск':'Ожидание'):early?'До записи':level(k);
          info+=`<tr><td>№ ${id}</td><td>${d?pretty(d.date)+' · '+d.time:'—'}</td><td>${d?digits(d,x):'—'}</td><td>${LABELS[k]??'—'}</td><td>${label}</td></tr>`;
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
    ${rows?table(['Тиражи · запись, МСК','Метод','Набор','Проверено','Призовых','8+1','Статус'],rows,'id="journal"'):'<p class="empty">Выберите метод на вкладке «Прогноз» и нажмите «Записать в журнал».</p>'}
    <p class="note">Нажмите на диапазон тиражей для подробной проверки. Выделены совпавшие числа. Учитываются только результаты с временем розыгрыша позже записи. Пропущенные тиражи остаются без оценки до загрузки.</p></section>`;
  }
  function drawRandom(){
    const bag=fields.slice();
    for(let i=0;i<8;i++){
      const span=20-i;
      const bytes=new Uint8Array(1);
      do {crypto.getRandomValues(bytes);} while(bytes[0]>=256-256%span);
      const j=i+(bytes[0]%span);
      [bag[i],bag[j]]=[bag[j],bag[i]];
    }
    return normalize({numbers:bag.slice(0,8),bonus:1+crypto.getRandomValues(new Uint8Array(1))[0]%4});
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
    const result=systemTicket(systemMain,systemBonus);
    const sizes=Array.from({length:13},(_,i)=>[i+8,i+8]);
    return `<section class="panel system" id="system-summary" data-lines="${result.lines}" data-cost="${result.cost}">
      <div class="head"><h2>Развёрнутая ставка</h2><span class="tag">Модель ×1 · ${PRICE} ₽ за комбинацию</span></div>
      <div class="row"><label class="inline">Чисел в поле 1 <select id="system-main">${choice(sizes,systemMain)}</select></label>
      <label class="inline">Чисел в поле 2 <select id="system-bonus">${choice(seconds.map(v=>[v,v]),systemBonus)}</select></label></div>
      ${metrics([['Комбинаций',n(result.lines)],['За один тираж',money(result.cost)],['Хотя бы одна выплата',chanceText(result.prize)],['Суперприз',chanceText(result.jackpot)]])}
      <p class="note">Здесь можно изменить количество отмеченных чисел, сохранив основной набор. Рассчитаны все комбинации 8+1 внутри выбранных полей. Вероятности учитывают их пересечения в одном тираже. Выплата может быть меньше общей стоимости. Доступность конкретной ставки уточняйте у оператора.</p>
    </section>`;
  }
  function setsView(){
    const ready=validSet(active);
    const saved=sets.some(s=>same(s,active));
    const picks=fields.map(k=>`<button data-pick="${k}" aria-pressed="${active.numbers.includes(k)}" ${active.numbers.length===8&&!active.numbers.includes(k)?'disabled':''}>${k}</button>`).join('');
    const bonuses=seconds.map(k=>`<button data-bonus="${k}" aria-pressed="${active.bonus===k}">${k}</button>`).join('');
    let financial='<p class="sub">Отметьте восемь разных чисел в первом поле и одно во втором. После этого здесь появятся расходы и выплаты за выбранный период.</p>';
    let distribution='';
    if(ready){
      const sc=stats.saved.score;
      const hist=historical(sample,active);
      const gaps=[];
      if(hist.missingPrices)gaps.push(`без цены — ${hist.missingPrices}`);
      if(hist.missingPayouts)gaps.push(`без суммы приза — ${hist.missingPayouts}`);
      const note=gaps.length?`Неполные данные по тиражам (${gaps.join(', ')}). Известные выплаты — ${money(hist.knownWon)}. Итог не определён.`:'Использованы опубликованные суммы на одного победителя. При ином числе победителей выплата могла бы измениться.';
      financial=`<div class="row"><span class="tag">${n(sc.hits)} призовых из ${n(stats.count)}</span><span class="tag">${n(sc.jackpots)} суперпризов</span></div>
        ${metrics([['Расход',money(hist.cost)],['Выплаты',money(hist.won)],['Итог',money(hist.net)],['Доля призовых',percent(sc.rate)]])}
        <p class="note">${note}</p><div class="band flow">Итог при цене ${PRICE} ₽ ×1 <strong>${money(sc.net)}</strong></div>
        <p class="note">При неизменном тарифе расход ${money(sc.cost)}, выплата ${money(sc.payout)}. Если выпал суперприз, точная сумма в этой модели неизвестна. ${unknownNote}</p>`;
      const rows=stats.saved.distribution.map(e=>`<tr class="${e.hits&&winner(e.value)?'active':''}"><td>${LABELS[e.value]}</td><td>${e.hits}</td><td>${percent(e.frequency)}</td><td>${chanceText(e.p)}</td><td>${pauses(e)}</td><td>${n(e.record)}</td><td>${e.value===0?'Суперприз':money(PAYOUTS[e.value])}</td></tr>`).join('');
      distribution=`<section class="panel"><div class="head"><h2>Совпадения с набором</h2><button data-action="show-hits" class="compact">Призовые тиражи →</button></div>
      ${table(['Угадано','Тиражей','Частота','Теория','Пауза','Рекорд','Тариф ×1'],rows,'id="distribution"')}
      <p class="note">За ${countText(horizon)} шанс хотя бы одного приза — ${seriesPercent(stats.saved.prize.p,horizon)}, суперприза — ${seriesPercent(stats.saved.jackpot.p,horizon,chanceText)}. Расчёты до налогов, без акций.</p></section>`;
    }
    const savedRows=sets.map((x,i)=>`<tr class="${same(x,active)?'active':''}"><td><button class="link" data-saved="${i}">${combo(x)}</button></td><td>${sum(x.numbers)}</td><td>${ready?matches(active,x).label:'—'}</td><td><button class="link danger" data-remove="${i}">Удалить</button></td></tr>`).join('');
    return `<div class="grid equal"><section class="panel"><div class="head"><h2>Мой набор</h2><span id="pick-count" class="tag">${active.numbers.length} из 8 · ${active.bonus?1:0} из 1</span></div>
      <div class="choice-line"><strong>Поле 1</strong><small>Выберите 8 из 20</small></div>
      <div class="pick-grid">${picks}</div>
      <div class="field-two"><div class="choice-line"><strong>Поле 2</strong><small>Выберите 1 из 4</small></div>
      <div class="pick-grid">${bonuses}</div></div>
      <div class="choices flow"><button class="primary" data-action="save-set" ${!ready||saved?'disabled':''}>${saved?'Сохранено':'Сохранить'}</button>
      <button data-action="random">Случайный</button><button data-action="clear-set">Очистить</button></div>
      <p class="note">Во втором поле можно повторить число из первого. Для замены числа в заполненном первом поле сначала снимите с него выделение.</p>
      </section><section class="panel accent"><div class="head"><h2>По ценам и выплатам архива</h2></div>${financial}</section></div>
      ${systemView()}
      <section class="panel"><div class="head"><h2>Сохранённые наборы</h2><span class="tag">${sets.length} из 100</span></div>
      ${savedRows?table(['Набор','Сумма поля 1','Общие с моим набором','Действие'],savedRows,'id="saved-sets"'):'<p class="sub">Сохраните набор, чтобы быстро открыть его при следующем запуске.</p>'}</section>${distribution}`;
  }
  // Split at gaps as well as price changes, even when a tariff returns later.
  function priceRuns(rows,limit){
    const spans=[];
    for(let i=rows.length-1;i>=0;i--){
      const row=rows[i], span=spans.at(-1);
      if(span && span.price===row.price && row.id===span.start-1){
        span.start=row.id;
        span.count++;
      } else {
        if(spans.length>=limit)break;
        spans.push({start:row.id,end:row.id,price:row.price,count:1});
      }
    }
    return spans;
  }
  function priceHistory(){
    const spans=priceRuns(sample,4);
    const items=spans.map(s=>`<button class="price-span" data-price-start="${s.start}" data-price-end="${s.end}">
      <strong>${money(s.price)}</strong><span>${countText(s.count)}</span>
      <small>№ ${s.start}${s.end!==s.start?'–'+s.end:''}</small></button>`).join('');
    return `<section class="panel prices"><div class="head"><h2>Как менялась цена</h2><span class="tag">За выбранный период</span></div>
      <div class="price-grid">${items}</div>
      <p class="note">Здесь показаны последние отрезки с одной ценой до применения поиска. Нажмите на цену, чтобы выбрать эти тиражи для анализа. При одной цене суммы выплат могли различаться.</p></section>`;
  }
  function archiveView(){
    const chosen=validSet(active);
    const recent=[...sample].reverse();
    const text=query.trim().replace(/^№\s*/,'');
    const required=text?text.split(/[,\s;]+/).filter(Boolean).map(Number):[];
    const byId=required.length===1&&required[0]>20;
    const filtered=recent.filter(d=>{
      if(field2&&d.bonus!==field2)return false;
      if(text&&!(byId?d.id===required[0]:required.length&&required.every(k=>d.numbers.includes(k))))return false;
      if(by==='all'||!chosen)return true;
      const k=matches(active,d).index;return by==='prize'?winner(k):k===Number(by);
    });
    const pages=Math.max(1,Math.ceil(filtered.length/40));page=Math.min(pages-1,Math.max(0,page));
    const rows=filtered.slice(page*40,(page+1)*40).map(d=>{
      const k=chosen?matches(active,d).index:null;
      const amount=k===null?null:winner(k)?(d.payouts?.[k]||null):0;
      const source=sortNumbers?normalize(d):d;
      const expanded=openDraw===d.id;
      const info=expanded?`<tr><td colspan="7"><div class="row"><b>Выплаты ×1</b>${LABELS.slice(0,9).map((label,i)=>`<span class="tag">${label} · ${money(d.payouts?.[i]||null)}</span>`).join('')}<button class="compact" data-draw-set="${d.id}">В мои наборы</button></div></td></tr>`:'';
      return `<tr data-draw-id="${d.id}"><td><button class="link" aria-expanded="${expanded}" data-draw="${d.id}">${expanded?'▾':'▸'} № ${d.id}</button></td><td>${pretty(d.date)}<small class="quiet">${d.time}</small></td>
      <td>${digits(source,active)}</td><td>${sum(d.numbers)}</td><td>${money(d.price)}</td><td>${LABELS[k]??'—'}</td><td>${money(amount)}</td></tr>${info}`;
    }).join('');
    const options=[['all','Все тиражи'],['prize','Только призовые'],...HIT_WAYS.map((_,k)=>[String(k),`Угадано · ${LABELS[k]}`])];
    return `${priceHistory()}<section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag">${n(filtered.length)} из ${n(sample.length)}</span></div>
    <div class="row"><input id="search" type="search" aria-label="Номер тиража или числа" value="${escapeHtml(query)}" placeholder="№ тиража или числа поля 1" maxlength="80">
    <select id="bonus-filter" aria-label="Второе поле">${choice([[0,'Поле 2 · все'],...seconds.map(v=>[v,`Поле 2 · ${v}`])],field2)}</select>
    <select id="type" aria-label="Совпадения" ${chosen?'':'disabled'}>${choice(options,by)}</select>
    <button class="compact" data-action="clear-query">Сбросить</button>
    <label class="inline"><input type="checkbox" id="sort-numbers" ${sortNumbers?'checked':''}>По возрастанию</label></div>
    <p class="sub">${chosen?`Мой набор · ${combo(active)}. Совпадения выделены цветом.`:'Для подсчёта совпадений заполните оба поля на вкладке «Мои наборы».'} Время московское.</p>
    ${rows?table(['Тираж','Дата','Поле 1 и поле 2','Сумма поля 1','Цена','Угадано','Выплата'],rows,'id="archive-rows"'):'<p class="empty">Нет подходящих тиражей. Проверьте период и условия поиска.</p>'}
    <div class="pagination row"><button data-page="-1" ${page?'':'disabled'}>← Новее</button><span>${page+1} из ${pages}</span><button data-page="1" ${page+1<pages?'':'disabled'}>Старше →</button></div>
    <p class="note">До № ${boundary} включительно и с № ${boundary+1} доступны отдельные периоды. Нажмите на номер для просмотра выплат. Прочерк в призовой категории означает, что в архиве нет подтверждённой суммы на одного победителя. По умолчанию числа идут в порядке выпадения.</p></section>`;
  }

  function help(){
    return `<section class="panel"><div class="head"><h2>Как работает «${gameTitle}»</h2></div><div class="steps">
    <div><h3>Два независимых поля</h3><p>В первом поле выберите 8 разных чисел от 1 до 20, во втором — одно от 1 до 4. Число может повториться между полями. Запись 4+1 означает четыре совпадения в первом поле и одно во втором. Для суперприза нужны 8+1.</p></div>
    <div><h3>Классика ×1</h3><p>Калькулятор проверяет один стандартный набор. Приз дают 4+1 и любые пять или более совпадений в первом поле. При цене ${money(PRICE)} за 4+1 модель даёт ${money(PAYOUTS[8])}, за 5+0 — ${money(PAYOUTS[7])}. ${unknownNote} Дополнительные ставки на чётность, страховка и варианты с несколькими комбинациями не включены в расходы и выплаты.</p></div>
    <div><h3>Анализ</h3><p>Нажмите на число в любом поле. Под ним показана частота в выбранном периоде. Пауза — число тиражей подряд без события, знак ≥ означает неполную историю. Сумма и чётность учитывают только первое поле. Повторы проверяются между соседними тиражами в каждом поле отдельно.</p></div>
    <div><h3>Прогноз и проверка</h3><p>Для каждого поля метод выбирает числа независимо по предыдущим тиражам. Длина истории ограничивает подсчёт частот и пауз. Для сравнения методов на архиве набор пересчитывается перед каждым тиражом. Прошлые результаты не дают преимущества при независимом розыгрыше.</p></div>
    <div><h3>Журнал</h3><p>«Тиражей вперёд» задаёт длину серии от 1 до 1 000. Журнал фиксирует один набор на всю серию и проверяет его при поступлении данных. Тиражи, прошедшие до записи, исключаются. По нажатию на номер серии видны подробности.</p></div>
    <div><h3>Выплаты</h3><p>«Мои наборы» использует цены и суммы по каждому тиражу. Если выигравших не было, выплата по категории может быть неизвестна. Отдельная модель по ${PRICE} ₽ рассчитывает все тиражи по одному тарифу без налогов и акций. Сумма суперприза в ней неизвестна.</p></div>
    <div><h3>Развёрнутая ставка</h3><p>Число комбинаций равно количеству способов выбрать 8 из отмеченных чисел первого поля, умноженному на количество выбранных чисел второго поля. Например, из 9 и 2 получаются 18 комбинаций. Это отдельная модель на один тираж. Она не меняет набор в журнале.</p></div>
    <div><h3>Две серии тиражей</h3><p>Пункт «С последней смены цены» выбирает последние тиражи подряд по одной цене. На вкладке «Архив» можно выбрать и предыдущие цены. Для разделения серий выберите период до № ${boundary} включительно или с № ${boundary+1}. Обе серии используют одинаковые поля. Цены и выплаты могли меняться даже при прежней стоимости билета. Весь архив объединяет серии только по номеру тиража. <a target="_blank" rel="noopener noreferrer" href="${oldArchive}">Предыдущая серия ↗</a></p></div>
    <div><h3>Архив и хранение</h3><p>Время указано по Москве. После сверки в архиве появляются завершённые тиражи. При отсутствии сети доступны локальные данные. Журнал и наборы сохраняются на этом компьютере отдельно от других лотерей. <a target="_blank" rel="noopener noreferrer" href="https://www.lotonews.ru/draws/archive/rapido${variant}">Источник результатов ↗</a></p></div>
    </div></section>`;
  }
  document.addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if(!btn||btn.disabled)return;
    const k=btn.dataset;
    if(k.tab)return changeTab(k.tab);
    if(k.event){
      if(btn.classList.contains('cell'))part=k.event.startsWith('number_')?'numbers':'bonuses';
      metric=k.event;render();
      if(!btn.classList.contains('cell')||$('detail').getBoundingClientRect().top>window.innerHeight)$('detail').scrollIntoView({block:'nearest'});
      return;
    }
    if(k.group){part=k.group;metric=events()[0].key;render();return;}
    if(k.method){method=k.method;render();window.scrollTo(0,0);return;}
    if(k.pick||k.bonus){
      const value=Number(k.pick||k.bonus);
      if(k.bonus)active.bonus=active.bonus===value?null:value;
      else if(active.numbers.includes(value))active.numbers=active.numbers.filter(x=>x!==value);
      else if(active.numbers.length<8)active.numbers=[...active.numbers,value].sort((a,b)=>a-b);
      by='all';message('');render();
      document.querySelector(`[data-${k.pick?'pick':'bonus'}="${value}"]`)?.focus({preventScroll:true});return;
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
      case 'random':selectSet(drawRandom());break;
      case 'clear-set':active=empty();by='all';message('');render();break;
      case 'show-hits':field2=0;by='prize';page=0;query='';changeTab('archive');break;
      case 'clear-query':field2=0;query='';by='all';page=0;openDraw=null;render();break;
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
      case 'system-bonus':systemBonus=Number(el.value);break;
      case 'method':method=el.value;break;
      case 'probability':selectedGroup=el.value;break;
      case 'bonus-filter':field2=+el.value;page=0;break;
      case 'type':by=el.value;page=0;break;
      case 'sort-numbers':sortNumbers=el.checked;break;
      default:return;
    }
    message('');render();$(el.id)?.focus({preventScroll:true});
  });
  bindHorizon(()=>horizon,value=>{horizon=value;message('');render();});
  const verifyForecast=startArchive('stoloto'+variant,(rows,checked,changed)=>{
    // The shared loader renders the first field before every snapshot, even if unchanged.
    if(rows.length){
      const result=rows.at(-1),bonus=document.createElement('b');
      bonus.textContent=result.bonus;bonus.title='Поле 2';
      $('latest-digits').append(bonus);
      $('latest-digits').setAttribute('aria-label',`Поле 1 — ${result.numbers.join(', ')}. Поле 2 — ${result.bonus}`);
    }
    if(!changed)return;
    draws=rows;index=new Map(rows.map(d=>[d.id,d]));cachedTest=null;
    render();
  });
}
