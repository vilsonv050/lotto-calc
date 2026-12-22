import { $, money, n, percent, pretty, seriesPercent, pauses, bounded, escapeHtml,
  table, choice, countText, metrics, message, formatClock, horizons, storage,
  bindHorizon,startArchive, initRange, filterDraws } from './stoloto-common.mjs';
// Обе игры используют независимые архивы, наборы, журнал и настройки темы.
export function mountFour({variant,gameTitle,code},math) {
  const {analyze,forecast,backtest,systemTicket,normalize,LABELS,matches,categoryCount,
    isPrize,drawPayout,PRIZE_P,JACKPOT_P,PRIZE_11,PRIZE_12,PRICE,CATEGORIES,TOTAL,HIT_WAYS}=math;
  const mini=variant==='mini';
  const {readSets,persist,readJournal}=storage('fc.stoloto.'+variant+'.v1.');
  const fields=Array.from({length:20},(_,i)=>i+1);
  const methods={frequent:'Частые числа',rare:'Редкие числа',overdue:'Длинные паузы'};
  const descriptions={
    frequent:'В каждом поле взяты самые частые числа за выбранную историю.',
    rare:'В каждом поле взяты самые редкие числа, включая те, что не выпадали.',
    overdue:'В каждом поле выбраны числа с самой длинной текущей паузой в пределах истории метода.'
  };
  const parts={numbers:'Поле 1',second:'Поле 2',sums:'Сумма 1',secondSums:'Сумма 2',allSums:'Общая сумма',
    odd:'Нечётные 1',secondOdd:'Нечётные 2',parity:'Чётность сумм',repeats:'Повторы 1',secondRepeats:'Повторы 2',overlap:'Общие в полях'};
  const empty=()=>({numbers:[],second:[]});
  const validField=a=>Array.isArray(a)&&a.length===4&&a.every(k=>Number.isInteger(k)&&k>=1&&k<=20)&&new Set(a).size===4;
  const validSet=x=>x&&validField(x.numbers)&&validField(x.second);
  const same=(a,b)=>a.second.join()===b.second.join()&&a.numbers.join()===b.numbers.join();
  const digits=(x,mark=empty())=>`<div class="picks">${['numbers','second'].map((key,i)=>x[key].map(v=>
    `<b title="Поле ${i+1}" class="${i?'other ':''}${mark[key].includes(v)?'match':''}">${v}</b>`).join('')).join('')}</div>`;
  const combo=x=>`${x.numbers.join(' ')} <strong> / ${x.second.join(' ')}</strong>`;
  const sum=arr=>arr.reduce((a,b)=>a+b,0);
  const level=(k,d)=>k===0?'Суперприз':isPrize(k,d)===null?'Категория неизвестна':isPrize(k,d)?'Приз':'Без приза';
  const groupName=k=>{
    const [a,b]=LABELS[k].split('+');
    return a===b?LABELS[k]:LABELS[k]+' или '+b+'+'+a;
  };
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
  let systemMain=4,systemSecond=4,systemCategories=CATEGORIES;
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
    return `<div class="grid"><section class="panel"><div class="head"><h2>Поле 1 · частота чисел</h2><span class="tag">4 из 20 · 20%</span></div>
      <div class="heat">${tiles(stats.numbers)}</div>
      <div class="field-two"><div class="head"><h2>Поле 2</h2><span class="tag">4 из 20 · 20%</span></div>
      <div class="heat">${tiles(stats.second)}</div></div></section>${detail}</div>
      <section class="panel"><div class="head"><h2>События и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['default','По порядку'],['hits','По частоте'],['current','По текущей паузе'],['record','По рекорду']],order)}</select></label></div>
      <div class="choices bleed">${buttons}</div>
      ${['repeats','secondRepeats'].includes(part)?`<p class="sub">Сравниваем только соседние тиражи без пропусков. Доступно пар — ${n(stats.transitions)}.</p>`:''}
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
      <label class="inline">История <select id="window-size">${choice([10,20,30,50,100,200,500].map(k=>[k,countText(k)]),windowSize)}</select></label></div>`;
    const record=pred.ready?`<div id="forecast-label">Поле 1 · четыре числа &nbsp; / &nbsp; Поле 2 · четыре числа</div><div id="prediction">${digits(pred[method])}</div><p class="sub">${descriptions[method]} При равенстве выбираем меньший номер.</p>
      <div class="row">${replay?'<span class="muted">Для записи выберите период по последний тираж.</span>':'<button id="save-prediction" class="primary" data-action="save-prediction">Записать в журнал</button>'}
      <button data-action="forecast-set">Проверить набор</button></div>`:`<p class="notice flow">Есть ${countText(pred.available)} подряд. Уменьшите историю метода или расширьте период.</p>`;
    const scores=Object.entries(methods).map(([k,label])=>{
      const sc=test[k];return `<tr class="${k===method?'active':''}"><td><button class="link" data-method="${k}">${label}</button></td><td>${sc.unknownCategories?'≥ ':''}${n(sc.hits)}</td><td>${percent(sc.rate)}</td><td>${n(sc.jackpots)}</td><td>${n(sc.averageFirst)}</td><td>${n(sc.averageSecond)}</td><td>${money(sc.cost)}</td><td>${money(sc.payout)}</td><td>${money(sc.net)}</td></tr>`;
    }).join('');
    const groups=[['prize','Приз · '+CATEGORIES+' категорий',PRIZE_P],['alternate',mini?'Приз · 12 категорий':'Приз · 11 категорий',mini?PRIZE_12:PRIZE_11],['jackpot','Суперприз · 4+4',JACKPOT_P],
      ...HIT_WAYS.map((w,k)=>[String(k),`Совпадения · ${groupName(k)}`,w/TOTAL])];
    const p=groups.find(g=>g[0]===selectedGroup)[2];
    return `<div class="grid"><section class="panel"><div class="head"><h2>${replay?'Исторический расчёт':'Прогноз'} ${target}</h2></div>${choices}${record}</section>
    <section class="panel accent"><div class="super">Одна комбинация · 4 + 4</div><div class="hero">${percent(PRIZE_P)}</div><p class="muted">Шанс на выплату за один тираж</p>
    <div class="band flow">Суперприз за 4+4 совпадения<br><strong>1 из ${n(TOTAL)}</strong></div><p class="note">По таблице из ${CATEGORIES} категорий 2+0 ${mini?'не даёт приза':'даёт приз'}. Прошлые тиражи не меняют шансы следующего.</p></section></div>
    <section class="panel"><div class="head"><h2>Шанс хотя бы один раз за серию</h2><select id="probability" aria-label="Событие">${choice(groups,selectedGroup)}</select></div>
    ${horizons(p,horizon,chanceText)}</section>
    <section class="panel"><div class="head"><h2>Проверка на архиве</h2><span id="test-count" class="tag" data-count="${test.tested}">${countText(test.tested)}</span></div>
    ${test.tested?`<p class="sub">Цели № ${test.firstId}–${test.lastId}. Перед каждой целью брались только предыдущие ${countText(windowSize)} подряд. ${test.frequent.expected===null?'Для части тиражей нет информации о призовых категориях.':`По таблицам этих тиражей в среднем ожидалось ${n(test.frequent.expected)} призовых исходов.`}</p>
    ${table(['Метод','Призовых','Доля','4+4','Среднее · поле 1','Среднее · поле 2','Расход','Выплаты','Итог'],scores,'id="backtest"')}
    <p class="note">Метод пересчитывается перед каждым тиражом. Используем цену и выплаты на одного победителя из архива. Прочерк означает, что сумма не подтверждена. Знак ≥ показывает нижнюю границу при неизвестной категории. В журнале набор фиксируется на всю серию.</p>`:'<p>Для проверки нужна непрерывная история и ещё один тираж после неё.</p>'}</section>`;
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
      let known=0,prizes=0,jackpots=0,late=0,unconfirmed=0,info='';
      for(let id=x.start;id<x.start+x.horizon;id++){
        const d=index.get(id);
        const early=d&&Date.parse(`${d.date}T${d.time}+03:00`)<=x.created;
        const result=d&&!early?matches(x,d):null,k=result?.index??null;
        if(early)late++;
        if(k!==null){known++;if(isPrize(k,d))prizes++;if(isPrize(k,d)===null)unconfirmed++;if(k===0)jackpots++;}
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
        <td>${known} из ${x.horizon}${late?`<small class="quiet">Исключено ${late}</small>`:''}</td><td>${known?(unconfirmed?'≥ ':'')+prizes:'—'}</td><td>${known?jackpots:'—'}</td><td><span class="tag ${prizes?'ok':''}">${label}</span></td></tr>${extra}`;
    }).join('');
    return `<section class="panel"><div class="head"><h2>Журнал прогнозов</h2><button class="primary" data-tab="forecast">К прогнозу</button></div>
    ${rows?table(['Тиражи · запись, МСК','Метод','Набор','Проверено','Призовых','4+4','Статус'],rows,'id="journal"'):'<p class="empty">Выберите метод на вкладке «Прогноз» и нажмите «Записать в журнал».</p>'}
    <p class="note">Нажмите на диапазон тиражей для подробной проверки. Выделены совпавшие числа. Учитываются только результаты с временем розыгрыша позже записи. Пропущенные тиражи остаются без оценки до загрузки.</p></section>`;
  }
  function randomField(){
    const bag=fields.slice();
    for(let i=0;i<4;i++){
      const span=20-i;
      const bytes=new Uint8Array(1);
      do {crypto.getRandomValues(bytes);} while(bytes[0]>=256-256%span);
      const j=i+(bytes[0]%span);
      [bag[i],bag[j]]=[bag[j],bag[i]];
    }
    return bag.slice(0,4);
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
    const result=systemTicket(systemMain,systemSecond,systemCategories);
    const sizes=fields.slice(3).map(v=>[v,v]);
    const caution=mini?(result.lines>44100||result.cost>2999999):result.lines>11900;
    return `<section class="panel system" id="system-summary" data-lines="${result.lines}" data-cost="${result.cost}">
      <div class="head"><h2>Развёрнутая ставка</h2><span class="tag">${PRICE} ₽ за комбинацию</span></div>
      <div class="row"><label class="inline">Чисел в поле 1 <select id="system-main">${choice(sizes,systemMain)}</select></label>
      <label class="inline">Чисел в поле 2 <select id="system-second">${choice(sizes,systemSecond)}</select></label>
      <label class="inline">Категорий <select id="system-categories">${choice([[11,'11 · без 2+0'],[12,'12 · с 2+0']],systemCategories)}</select></label></div>
      <div class="metrics"><div><small>Комбинаций</small><b id="system-lines">${n(result.lines)}</b></div>
      <div><small>За один тираж</small><b>${money(result.cost)}</b></div>
      <div><small>Хотя бы один приз</small><b>${chanceText(result.prize)}</b></div>
      <div><small>Суперприз</small><b>${chanceText(result.jackpot)}</b></div></div>
      ${caution?`<p class="notice">Теоретический расчёт. ${mini?'Размер набора превышает указанные на сайте ограничения по числу комбинаций или цене билета.':'По опубликованной справке Столото в одном развёрнутом билете до 11 900 комбинаций.'}</p>`:''}
      <p class="note">Для каждого поля берутся все четвёрки из отмеченных чисел. Шанс хотя бы одного приза учитывает пересечение комбинаций. Выплата может быть меньше стоимости набора. Доступность конкретной ставки зависит от условий тиража.</p>
    </section>`;
  }
  function setsView(){
    const ready=validSet(active);
    const saved=sets.some(s=>same(s,active));
    const picks=(key,tag)=>fields.map(k=>`<button data-${tag}="${k}" aria-pressed="${active[key].includes(k)}" ${active[key].length===4&&!active[key].includes(k)?'disabled':''}>${k}</button>`).join('');
    let financial='<p class="sub">Отметьте по четыре числа в каждом поле. Здесь появятся расходы и выплаты за выбранный период.</p>';
    let distribution='';
    if(ready){
      const sc=stats.saved.score;
      const hist=sc;
      const gaps=[];
      if(hist.missingPrices)gaps.push(`без цены — ${hist.missingPrices}`);
      if(hist.missingPayouts)gaps.push(`без суммы приза — ${hist.missingPayouts}`);
      const note=gaps.length?`Неполные данные по тиражам (${gaps.join(', ')}). Известные выплаты — ${money(hist.knownWon)}. Итог не определён.`:'Использованы опубликованные суммы на одного победителя. При ином числе победителей выплата могла бы измениться.';
      financial=`<div class="row"><span class="tag">${sc.unknownCategories?'≥ ':''}${n(sc.hits)} призовых из ${n(stats.count)}</span><span class="tag">${n(sc.jackpots)} суперпризов</span></div>
        ${metrics([['Расход',money(hist.cost)],['Выплаты',money(hist.won)],['Итог',money(hist.net)],['Доля призовых',percent(sc.rate)]])}
        <p class="note">${note}</p><div class="band flow">В среднем угадано за тираж</div>
        ${metrics([['Поле 1',n(sc.averageFirst)],['Поле 2',n(sc.averageSecond)]])}
        <p class="note">Отдельно проверяем каждое поле. Например, 1+3 и 3+1 дают одну призовую категорию. Для расчёта выигрыша важны действовавшие в тираже условия.</p>`;
      const rows=stats.saved.distribution.map(e=>`<tr class="${e.hits&&e.value<CATEGORIES?'active':''}"><td>${groupName(e.value)}</td><td>${e.hits}</td><td>${percent(e.frequency)}</td><td>${chanceText(e.p)}</td><td>${pauses(e)}</td><td>${n(e.record)}</td><td>${e.value===0?'Суперприз':e.value<CATEGORIES?'Приз':'Без приза'}</td></tr>`).join('');
      distribution=`<section class="panel"><div class="head"><h2>Совпадения с набором</h2><button data-action="show-hits" class="compact">Призовые тиражи →</button></div>
      ${table(['Угадано','Тиражей','Частота','Теория','Пауза','Рекорд','Сейчас'],rows,'id="distribution"')}
      <p class="note">По таблице из ${CATEGORIES} категорий за ${countText(horizon)} шанс хотя бы одного приза — ${seriesPercent(stats.saved.prize.p,horizon)}, суперприза — ${seriesPercent(stats.saved.jackpot.p,horizon,chanceText)}. Расчёты до налогов, без акций.</p></section>`;
    }
    const savedRows=sets.map((x,i)=>`<tr class="${same(x,active)?'active':''}"><td><button class="link" data-saved="${i}">${combo(x)}</button></td><td>${sum(x.numbers)} / ${sum(x.second)}</td><td>${ready?matches(active,x).label:'—'}</td><td><button class="link danger" data-remove="${i}">Удалить</button></td></tr>`).join('');
    return `<div class="grid equal"><section class="panel"><div class="head"><h2>Мой набор</h2><span id="pick-count" class="tag">${active.numbers.length} из 4 · ${active.second.length} из 4</span></div>
      <div class="choice-line"><strong>Поле 1</strong><small>Выберите 4 из 20</small></div>
      <div class="pick-grid">${picks('numbers','pick')}</div>
      <div class="field-two"><div class="choice-line"><strong>Поле 2</strong><small>Выберите 4 из 20</small></div>
      <div class="pick-grid">${picks('second','second')}</div></div>
      <div class="choices flow"><button class="primary" data-action="save-set" ${!ready||saved?'disabled':''}>${saved?'Сохранено':'Сохранить'}</button>
      <button data-action="random">Случайный</button><button data-action="clear-set">Очистить</button></div>
      <p class="note">Во втором поле можно повторить число из первого. Для замены числа в заполненном поле сначала снимите с него выделение.</p>
      </section><section class="panel accent"><div class="head"><h2>По ценам и выплатам архива</h2></div>${financial}</section></div>
      ${systemView()}
      <section class="panel"><div class="head"><h2>Сохранённые наборы</h2><span class="tag">${sets.length} из 100</span></div>
      ${savedRows?table(['Набор','Суммы полей','Общие с моим набором','Действие'],savedRows,'id="saved-sets"'):'<p class="sub">Сохраните набор, чтобы быстро открыть его при следующем запуске.</p>'}</section>${distribution}`;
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
    const byId=required.length===1&&(required[0]>20||query.trim().startsWith('№'));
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
      const info=expanded?`<tr><td colspan="7"><div class="row"><b>${categoryCount(d)?'Выплаты ×1':'Нет опубликованной таблицы'}</b>${LABELS.slice(0,categoryCount(d)??0).map((label,i)=>`<span class="tag">${label} · ${money(d.payouts?.[i]||null)}</span>`).join('')}<button class="compact" data-draw-set="${d.id}">В мои наборы</button></div></td></tr>`:'';
      return `<tr data-draw-id="${d.id}"><td><button class="link" aria-expanded="${expanded}" data-draw="${d.id}">${expanded?'▾':'▸'} № ${d.id}</button></td><td>${pretty(d.date)}<small class="quiet">${d.time}</small></td>
      <td>${digits(source,active)}</td><td>${sum(d.numbers)} / ${sum(d.second)}</td><td>${money(d.price)}</td><td>${result?.label??'—'}</td><td>${money(amount)}</td></tr>${info}`;
    }).join('');
    const options=[['all','Все тиражи'],['prize','Только призовые'],...HIT_WAYS.map((_,k)=>[String(k),`Угадано · ${groupName(k)}`])];
    return `${priceHistory()}<section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag">${n(filtered.length)} из ${n(sample.length)}</span></div>
    <div class="row"><input id="search" type="search" aria-label="Номер тиража или числа" value="${escapeHtml(query)}" placeholder="№ тиража или числа поля 1" maxlength="80">
    <select id="second-filter" aria-label="Второе поле">${choice([[0,'Поле 2 · все'],...fields.map(v=>[v,`Поле 2 · ${v}`])],field2)}</select>
    <select id="type" aria-label="Совпадения" ${chosen?'':'disabled'}>${choice(options,by)}</select>
    <button class="compact" data-action="clear-query">Сбросить</button>
    <label class="inline"><input type="checkbox" id="sort-numbers" ${sortNumbers?'checked':''}>По возрастанию</label></div>
    <p class="sub">${chosen?`Мой набор · ${combo(active)}. Совпадения выделены цветом.`:'Для подсчёта совпадений заполните оба поля на вкладке «Мои наборы».'} Время московское.</p>
    ${rows?table(['Тираж','Дата','Поле 1 и поле 2','Суммы полей','Цена','Угадано','Выплата'],rows,'id="archive-rows"'):'<p class="empty">Нет подходящих тиражей. Проверьте период и условия поиска.</p>'}
    <div class="pagination row"><button data-page="-1" ${page?'':'disabled'}>← Новее</button><span>${page+1} из ${pages}</span><button data-page="1" ${page+1<pages?'':'disabled'}>Старше →</button></div>
    <p class="note">Совпадения в столбце «Угадано» идут по порядку полей. Категории 3+1 и 1+3 равнозначны. Номер тиража до 20 вводите со знаком №. Нажмите на номер для просмотра выплат. Прочерк в призовой категории означает, что в архиве нет подтверждённой суммы на одного победителя. По умолчанию числа идут в порядке выпадения.</p></section>`;
  }

  function help(){
    return `<section class="panel"><div class="head"><h2>Как работает «${gameTitle}»</h2></div><div class="steps">
    <div><h3>Два независимых поля</h3><p>В каждом поле выбирают четыре разных числа от 1 до 20. Одно и то же число может встретиться в обоих полях. Сравнение идёт строго по полям, порядок чисел внутри них не важен. Например, три совпадения в первом поле и одно во втором записываются как 3+1. Категория у 1+3 та же.</p></div>
    <div><h3>Призовые категории</h3><p>${mini?`В <a target="_blank" rel="noopener noreferrer" href="https://www.stoloto.ru/press/news/2026/10/26/menishe-kategoriy-vyigryshey-v-sportloto-4-iz-20-mini">«Мини» с 26 октября 2026 года</a> стало 11 категорий. По тираж № 4650 включительно комбинация 2+0 давала приз. Начиная с № 4651 она не выигрывает. Для приза нужно хотя бы три совпадения по сумме двух полей.`:'В таблице из 12 категорий выигрывает билет хотя бы с двумя совпадениями в одном из полей. Комбинации 2+0 и 0+2 призовые, а 1+1 приза не даёт. Размеры выплат меняются от тиража к тиражу.'} Суперприз разыгрывают за 4+4. В расчётах используется одна комбинация за ${money(PRICE)} по условиям на 16 декабря 2026 года.</p></div>
    <div><h3>Частоты и паузы</h3><p>Выпадение числа в одном поле имеет вероятность 20%. Суммы в каждом поле лежат от 10 до 74, общая — от 20 до 148. Повторы сравниваем с предыдущим тиражом в том же поле. Для общей части двух полей сравниваем их внутри одного тиража. Среднюю паузу и рекорд считаем по завершённым промежуткам без пропусков. Знак ≥ обозначает известную нижнюю границу.</p></div>
    <div><h3>Прогноз и журнал</h3><p>В каждом поле метод выбирает четыре числа из последних 10–500 последовательных тиражей. При проверке по архиву набор пересчитывается перед каждой целью. В журнале один прогноз фиксируется на всю серию. Учитываются только тиражи, прошедшие позже записи по часам компьютера. Прошлые частоты не повышают шанс отдельной комбинации.</p></div>
    <div><h3>Вероятности и развёрнутый набор</h3><p>В каждом поле C(20, 4) = 4 845 вариантов. В двух полях всего ${n(TOTAL)} равновероятных результатов. Для k совпадений в одном поле подходит C(4, k) × C(16, 4 − k) вариантов. Количество комбинаций при выборе m и n чисел равно C(m, 4) × C(n, 4). Для развёрнутого набора считаем все исходы, в которых выигрывает хотя бы одна из его комбинаций. Вероятность события хотя бы раз за t независимых тиражей равна 1 − (1 − p)ᵗ.</p></div>
    <div><h3>Расчёты по архиву</h3><p>Стартовая история ${mini?'с № 1 от 20 мая 2026 года':'с № 2015 от 8 июля 2020 года'}. Время московское. Цену и категорию берём из данных конкретного тиража. Если у призовой категории нет опубликованной суммы, итог остаётся неизвестным. Выплата на одного победителя могла бы измениться при другом числе победителей. Все суммы до налогов. Наборы и журнал сохраняются отдельно для каждой лотереи. <a target="_blank" rel="noopener noreferrer" href="https://www.lotonews.ru/draws/archive/${code}">Архив «Лотоновостей» ↗</a></p></div>
    </div></section>
    <section class="panel"><div class="head"><h2>Шансы по категориям</h2><span class="tag">${CATEGORIES} призовых</span></div>
    ${table(['Совпадения','Вариантов','Вероятность','По текущим правилам'],HIT_WAYS.map((w,k)=>`<tr><td>${groupName(k)}</td><td>${n(w)}</td><td>${chanceText(w/TOTAL)}</td><td>${k===0?'Суперприз':k<CATEGORIES?'Приз':'Без приза'}</td></tr>`).join(''))}
    <p class="note">Здесь показаны шансы для одного набора из четырёх чисел в каждом поле. Купить билет в приложении нельзя.</p></section>`;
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
      else if(active[name].length<4)active[name]=[...active[name],value].sort((a,b)=>a-b);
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
      case 'random':selectSet({numbers:randomField(),second:randomField()});break;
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
      case 'system-second':systemSecond=Number(el.value);break;
      case 'system-categories':systemCategories=Number(el.value);break;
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
  const verifyForecast=startArchive('stoloto'+variant,(rows,checked,changed)=>{
    // The shared loader renders the first field before every snapshot, even if unchanged.
    if(rows.length){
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
