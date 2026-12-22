import { $, money, n, percent, pretty, seriesPercent, pauses, bounded, escapeHtml,
  table, choice, countText, metrics, message, formatClock, horizons, storage,
  bindHorizon,startArchive, initRange, filterDraws } from './stoloto-common.mjs';
import { analyze, forecast, backtest, normalize, complement, matches, historical,
  PRIZE_P, JACKPOT_P, PRICE, PAYOUTS, TOTAL, HIT_WAYS } from './stolotoall-math.mjs';

const {readSets,persist,readJournal}=storage('fc.stoloto.all.v1.');
const fields=Array.from({length:24},(_,i)=>i+1);
const methods={frequent:'Частые числа',rare:'Редкие числа',overdue:'С паузой',inverse:'Обратный к частым'};
const descriptions={
  frequent:'Выбраны 12 самых частых чисел за период метода.',
  rare:'Выбраны 12 самых редких чисел за период метода, в том числе не выпавшие.',
  overdue:'В каждом тираже есть ровно 12 чисел с паузой. Это дополнение последнего результата.',
  inverse:'Выбраны 12 чисел, которые не попали в набор «Частые числа». Призовая категория у двух наборов всегда одна и та же.'
};
const parts={numbers:'Числа',odd:'Нечётные',sums:'Суммы',repeats:'Повторы',parity:'Чётность суммы'};
const validSet=a=>Array.isArray(a)&&a.length===12&&a.every(k=>Number.isInteger(k)&&k>=1&&k<=24)&&new Set(a).size===12;
const same=(a,b)=>a.join()===b.join();
const digits=(nums,mark=[])=>`<div class="picks">${nums.map(x=>`<b class="${mark.includes(x)?'match':''}">${x}</b>`).join('')}</div>`;
const sum=arr=>arr.reduce((a,b)=>a+b,0);
const winner=k=>k<=4||k>=8;
const level=k=>k===0||k===12?'Суперприз':winner(k)?'Приз':'Без приза';
const chanceText=p=>p!=null&&p>0&&p<.0001?(100*p).toLocaleString('ru-RU',{maximumSignificantDigits:4})+'%':percent(p);
const latest=()=>draws.at(-1);
const validMethod=m=>typeof m==='string'&&Object.hasOwn(methods,m);
let sets=readSets(validSet).map(normalize);
let journal=readJournal(x=>x&&validSet(x.numbers)&&validMethod(x.method)&&
  Number.isInteger(x.start)&&x.start>=1&&x.start<=1e7&&Number.isInteger(x.horizon)&&bounded(x.horizon,1,1000)&&
  Number.isInteger(x.window)&&bounded(x.window,1,10000)&&Number.isSafeInteger(x.created)&&x.created>0&&x.created<8640000000000000);
let draws=[], index=new Map(), sample=[], stats=null;
let tab='stats', part='numbers', metric='number_1', horizon=5, order='default', method='frequent', windowSize=50;
let active=sets[0]?.slice()||[], page=0, query='', by='all', openRecord=null, openDraw=null, sortNumbers=false;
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
  sample=filterDraws(draws);
  if(!sample.length){
    $('selection').textContent='Нет тиражей в этом диапазоне';
    $('content').innerHTML='<div class="panel empty"><h2>Нет данных за выбранный период</h2><button class="flow" data-action="reset">Показать весь архив</button></div>';return;
  }
  stats=analyze(sample,{horizon,numbers:tab==='sets'&&active.length===12?active:null});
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
  const tiles=stats.numbers.map(e=>`<button class="cell" aria-pressed="${selected.key===e.key}" data-event="${e.key}" title="${e.label} · ${e.hits} из ${stats.count} · пауза ${pauses(e)}"><b>${e.value}</b><span>${percent(e.frequency)}</span><i style="width:${100*e.frequency}%"></i></button>`).join('');
  const detail=`<section class="panel accent" id="detail"><div class="head"><h2>${selected.label}</h2><span class="tag">${n(selected.hits)} из ${n(selected.observations)}</span></div>
    <p class="quiet">${selected.lastId?`Последний раз в тираже № ${selected.lastId}`:'Нет совпадений в выбранном периоде'}</p>
    ${metrics([['Частота',percent(selected.frequency)],['Теория',chanceText(selected.p)],['Пауза сейчас',pauses(selected)],['Рекорд паузы',n(selected.record)]])}
    <div class="band"><small>Хотя бы раз за ${countText(horizon)}</small><div class="row"><strong>${seriesPercent(selected.p,horizon,chanceText)}</strong><button class="link compact push" data-tab="forecast">К прогнозу →</button></div></div></section>`;
  return `<div class="grid"><section class="panel"><div class="head"><h2>Частота чисел</h2><span class="tag">12 из 24 · норма 50%</span></div>
    <div class="heat">${tiles}</div><p class="note">Выберите число, чтобы узнать, сколько тиражей оно пропустило. Длина полоски показывает частоту за выбранный период.</p></section>${detail}</div>
    <section class="panel"><div class="head"><h2>События и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['default','По порядку'],['hits','По частоте'],['current','По текущей паузе'],['record','По рекорду']],order)}</select></label></div>
    <div class="choices bleed">${buttons}</div>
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
  const record=pred.ready?`<div id="prediction">${digits(pred[method])}</div><p class="sub">${descriptions[method]} При равной частоте сначала берём меньшие номера.</p>
    <div class="row">${replay?'<span class="muted">Для записи выберите период по последний тираж.</span>':'<button id="save-prediction" class="primary" data-action="save-prediction">Записать в журнал</button>'}
    <button data-action="forecast-set">Проверить набор</button></div>`:`<p class="notice flow">Есть ${countText(pred.available)} подряд. Уменьшите историю метода или расширьте период.</p>`;
  const scores=Object.entries(methods).map(([k,label])=>{
    const sc=test[k];return `<tr class="${k===method?'active':''}"><td><button class="link" data-method="${k}">${label}</button></td><td>${n(sc.hits)}</td><td>${percent(sc.rate)}</td><td>${n(sc.jackpots)}</td><td>${n(sc.average)}</td><td>${money(sc.cost)}</td><td>${money(sc.payout)}</td><td>${money(sc.net)}</td></tr>`;
  }).join('');
  const groups=[['prize','Любая призовая категория',PRIZE_P],['jackpot','Суперприз · 0 или 12',JACKPOT_P],
    ...HIT_WAYS.map((w,k)=>[String(k),`Совпадений · ${k}`,w/TOTAL])];
  const p=groups.find(g=>g[0]===selectedGroup)[2];
  return `<div class="grid"><section class="panel"><div class="head"><h2>${replay?'Исторический расчёт':'Прогноз'} ${target}</h2></div>${choices}${record}</section>
  <section class="panel accent"><div class="super">Любой набор из 12 чисел</div><div class="hero">${percent(PRIZE_P)}</div><p class="muted">Шанс на выплату за один тираж</p>
  <div class="band flow">Суперприз за 0 или 12 совпадений<br><strong>1 из ${n(TOTAL/2)}</strong></div><p class="note">Выплатой считается и возврат ставки. Прошлые тиражи не меняют будущие вероятности.</p></section></div>
  <section class="panel"><div class="head"><h2>Шанс хотя бы один раз за серию</h2><select id="probability" aria-label="Событие">${choice(groups,selectedGroup)}</select></div>
  ${horizons(p,horizon,chanceText)}</section>
  <section class="panel"><div class="head"><h2>Проверка на архиве</h2><span id="test-count" class="tag" data-count="${test.tested}">${countText(test.tested)}</span></div>
  ${test.tested?`<p class="sub">Цели № ${test.firstId}–${test.lastId}. Перед каждой целью брались только предыдущие ${countText(windowSize)} подряд. Теоретически ожидалось ${n(test.frequent.expected)} призовых исходов.</p>
  ${table(['Метод','Призовых','Доля','0 или 12','В среднем угадано','Расход','Выплаты','Итог'],scores,'id="backtest"')}
  <p class="note">Каждый метод пересчитывается перед следующим тиражом. Расчёт ×1 по ${PRICE} ₽ за один набор. При суперпризе итог остаётся неизвестным. В журнале один прогноз фиксируется на всю серию.</p>`:'<p>Для проверки нужна непрерывная история и ещё один тираж после неё.</p>'}</section>`;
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
    let known=0,prizes=0,jackpots=0,late=0,info='';
    for(let id=x.start;id<x.start+x.horizon;id++){
      const d=index.get(id);
      const early=d&&Date.parse(`${d.date}T${d.time}+03:00`)<=x.created;
      const k=d&&!early?matches(x.numbers,d.numbers):null;
      if(early)late++;
      if(k!==null){known++;if(winner(k))prizes++;if(k===0||k===12)jackpots++;}
      if(expanded){
        const label=!d?(latest()?.id>=id?'Пропуск':'Ожидание'):early?'До записи':level(k);
        info+=`<tr><td>№ ${id}</td><td>${d?pretty(d.date)+' · '+d.time:'—'}</td><td>${d?digits(d.numbers,x.numbers):'—'}</td><td>${n(k)}</td><td>${label}</td></tr>`;
      }
    }
    const done=known+late===x.horizon;
    const label=done?(known?'Завершён':'Вне проверки'):latest()?.id>=x.start+x.horizon-1?'Пропуски':known||late?'Идёт проверка':'Ожидание';
    const extra=expanded?`<tr><td colspan="7"><div class="series">${table(['Тираж','Время, МСК','Результат','Угадано','Статус'],info)}</div></td></tr>`:'';
    return `<tr><td><button class="link" data-record="${i}" aria-expanded="${expanded}">${expanded?'▾':'▸'} ${x.start}${x.horizon>1?'–'+(x.start+x.horizon-1):''}</button><small class="quiet">${formatClock(x.created)}</small></td>
      <td>${methods[x.method]}<small class="quiet">История ${x.window}</small></td><td><button class="link" data-journal-set="${i}" title="Открыть в моих наборах">${x.numbers.join(' ')}</button></td>
      <td>${known} из ${x.horizon}${late?`<small class="quiet">Исключено ${late}</small>`:''}</td><td>${known?prizes:'—'}</td><td>${known?jackpots:'—'}</td><td><span class="tag ${prizes?'ok':''}">${label}</span></td></tr>${extra}`;
  }).join('');
  return `<section class="panel"><div class="head"><h2>Журнал прогнозов</h2><button class="primary" data-tab="forecast">К прогнозу</button></div>
  ${rows?table(['Тиражи · запись, МСК','Метод','Набор','Проверено','Призовых','0 или 12','Статус'],rows,'id="journal"'):'<p class="empty">Выберите метод на вкладке «Прогноз» и нажмите «Записать в журнал».</p>'}
  <p class="note">Нажмите на диапазон тиражей для подробной проверки. Выделены совпавшие числа. Учитываются только результаты с временем розыгрыша позже записи. Пропущенные тиражи остаются без оценки до загрузки.</p></section>`;
}
function drawRandom(){
  const bag=fields.slice();
  for(let i=0;i<12;i++){
    const span=24-i;
    const bytes=new Uint8Array(1);
    do {crypto.getRandomValues(bytes);} while(bytes[0]>=256-256%span);
    const j=i+(bytes[0]%span);
    [bag[i],bag[j]]=[bag[j],bag[i]];
  }
  return normalize(bag.slice(0,12));
}
function selectSet(numbers) {
  active=normalize(numbers);by='all';page=0;changeTab('sets');
}
function saveSet(){
  if(!validSet(active)||sets.some(s=>same(s,active)))return;
  if(sets.length>=100){message('Можно сохранить до 100 наборов. Удалите один из ранее сохранённых.',true);return;}
  const next=[active.slice(),...sets];
  if(!persist('sets',next))return;
  const duplicate=sets.some(s=>same(s,complement(active)));
  sets=next;render();message(duplicate?'Сохранено. В списке уже есть дополнение с той же призовой категорией.':'Набор сохранён на этом компьютере.');
}
function setsView(){
  const ready=active.length===12;
  const saved=sets.some(s=>same(s,active));
  const picks=fields.map(k=>`<button data-pick="${k}" aria-pressed="${active.includes(k)}" ${ready&&!active.includes(k)?'disabled':''}>${k}</button>`).join('');
  let financial='<p class="sub">Отметьте 12 разных чисел или выберите готовый набор. Здесь появятся выплаты и стоимость участия по каждому тиражу.</p>';
  let distribution='';
  if(ready){
    const sc=stats.saved.score;
    const hist=historical(sample,active);
    const note=hist.missingPayouts||hist.missingPrices?`Не хватает цен для ${hist.missingPrices} тиражей и выплат для ${hist.missingPayouts} призовых исходов. Известные выплаты — ${money(hist.knownWon)}. Итог по неполным данным не определён.`:'Расчёт использует опубликованные суммы на одного победителя. При ином числе победителей выплата могла бы измениться.';
    financial=`<div class="row"><span class="tag">${n(sc.hits)} призовых из ${n(stats.count)}</span><span class="tag">${n(sc.jackpots)} суперпризов</span></div>
      ${metrics([['Расход',money(hist.cost)],['Выплаты',money(hist.won)],['Итог',money(hist.net)],['Доля призовых',percent(sc.rate)]])}
      <p class="note">${note}</p><div class="band flow">Итог при цене ${PRICE} ₽ ×1 <strong>${money(sc.net)}</strong></div>
      <p class="note">При неизменном тарифе расход ${money(sc.cost)}, выплата ${money(sc.payout)}. Если выпал суперприз, точная сумма в этой модели неизвестна.</p>`;
    const rows=stats.saved.distribution.map(e=>`<tr class="${e.hits&&winner(e.value)?'active':''}"><td>${e.value}</td><td>${e.hits}</td><td>${percent(e.frequency)}</td><td>${chanceText(e.p)}</td><td>${pauses(e)}</td><td>${n(e.record)}</td><td>${PAYOUTS[e.value]===null?'Суперприз':money(PAYOUTS[e.value])}</td></tr>`).join('');
    distribution=`<section class="panel"><div class="head"><h2>Совпадения с набором</h2><button data-action="show-hits" class="compact">Призовые тиражи →</button></div>
    ${table(['Угадано','Тиражей','Частота','Теория','Пауза','Рекорд','Тариф ×1'],rows,'id="distribution"')}
    <p class="note">За ${countText(horizon)} шанс хотя бы одного приза — ${seriesPercent(stats.saved.prize.p,horizon)}, суперприза — ${seriesPercent(stats.saved.jackpot.p,horizon,chanceText)}. Расчёты до налогов, без акций.</p></section>`;
  }
  const savedRows=sets.map((s,i)=>`<tr class="${same(s,active)?'active':''}"><td><button class="link" data-saved="${i}">${s.join(' ')}</button></td><td>${sum(s)}</td><td>${sets.some(other=>same(other,complement(s)))?'Есть':'—'}</td><td><button class="link danger" data-remove="${i}">Удалить</button></td></tr>`).join('');
  return `<div class="grid equal"><section class="panel"><div class="head"><h2>Мой набор</h2><span id="pick-count" class="tag">${active.length} из 12</span></div>
    <div class="pick-grid">${picks}</div>
    <div class="choices flow"><button class="primary" data-action="save-set" ${!ready||saved?'disabled':''}>${saved?'Сохранено':'Сохранить'}</button>
    <button data-action="random">Случайный</button><button data-action="invert" ${ready?'':'disabled'}>Обратный</button><button data-action="clear-set">Очистить</button></div>
    <p class="note">${ready?'Чтобы заменить число, снимите с него выделение. У обратного набора столько совпадений, сколько у вашего промахов. Призовая категория у них всегда одна.':'Выберите 12 чисел из 24. После двенадцатого числа расчёт выполнится автоматически.'}</p>
    </section><section class="panel accent"><div class="head"><h2>По ценам и выплатам архива</h2></div>${financial}</section></div>
    <section class="panel"><div class="head"><h2>Сохранённые наборы</h2><span class="tag">${sets.length} из 100</span></div>
    ${savedRows?table(['Набор','Сумма','Обратный в списке','Действие'],savedRows,'id="saved-sets"'):'<p class="sub">Сохраните набор, чтобы быстро открыть его при следующем запуске.</p>'}</section>${distribution}`;
}
function archiveView(){
  const chosen=validSet(active);
  const recent=[...sample].reverse();
  const text=query.trim().replace(/^№\s*/,'');
  const required=text?text.split(/[,\s;]+/).filter(Boolean).map(Number):[];
  const byId=required.length===1&&required[0]>24;
  const filtered=recent.filter(d=>{
    if(text&&!(byId?d.id===required[0]:required.length&&required.every(k=>d.numbers.includes(k))))return false;
    if(by==='all'||!chosen)return true;
    const k=matches(active,d.numbers);return by==='prize'?winner(k):k===Number(by);
  });
  const pages=Math.max(1,Math.ceil(filtered.length/40));page=Math.min(pages-1,Math.max(0,page));
  const rows=filtered.slice(page*40,(page+1)*40).map(d=>{
    const k=chosen?matches(active,d.numbers):null;
    const amount=k===null?null:winner(k)?(d.payouts?.[Math.min(k,12-k)]||null):0;
    const source=sortNumbers?normalize(d.numbers):d.numbers;
    const expanded=openDraw===d.id;
    const info=expanded?`<tr><td colspan="7"><div class="row"><b>Выплаты ×1</b>${[0,1,2,3,4].map(i=>`<span class="tag">${i} / ${12-i} · ${money(d.payouts?.[i]||null)}</span>`).join('')}<button class="compact" data-draw-set="${d.id}">В мои наборы</button></div></td></tr>`:'';
    return `<tr data-draw-id="${d.id}"><td><button class="link" aria-expanded="${expanded}" data-draw="${d.id}">${expanded?'▾':'▸'} № ${d.id}</button></td><td>${pretty(d.date)}<small class="quiet">${d.time}</small></td>
    <td>${digits(source,active)}</td><td>${sum(d.numbers)}</td><td>${money(d.price)}</td><td>${n(k)}</td><td>${money(amount)}</td></tr>${info}`;
  }).join('');
  const options=[['all','Все тиражи'],['prize','Только призовые'],...HIT_WAYS.map((_,k)=>[String(k),`Угадано · ${k}`])];
  return `<section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag">${n(filtered.length)} из ${n(sample.length)}</span></div>
  <div class="row"><input id="search" type="search" aria-label="Номер тиража или числа" value="${escapeHtml(query)}" placeholder="№ тиража или числа через пробел" maxlength="80">
  <select id="type" aria-label="Совпадения" ${chosen?'':'disabled'}>${choice(options,by)}</select>
  <button class="compact" data-action="clear-query">Сбросить</button>
  <label class="inline"><input type="checkbox" id="sort-numbers" ${sortNumbers?'checked':''}>По возрастанию</label></div>
  <p class="sub">${chosen?`Мой набор · ${active.join(' ')}. Совпадения выделены цветом.`:'Для подсчёта совпадений выберите 12 чисел на вкладке «Мои наборы».'} Время московское.</p>
  ${rows?table(['Тираж','Дата','Выпавшие числа','Сумма','Цена','Угадано','Выплата'],rows,'id="archive-rows"'):'<p class="empty">Нет подходящих тиражей. Проверьте период и условия поиска.</p>'}
  <div class="pagination row"><button data-page="-1" ${page?'':'disabled'}>← Новее</button><span>${page+1} из ${pages}</span><button data-page="1" ${page+1<pages?'':'disabled'}>Старше →</button></div>
  <p class="note">Нажмите на номер для просмотра выплат. Прочерк в призовой категории означает, что сумма не опубликована. По умолчанию числа идут в порядке выпадения.</p></section>`;
}

function help(){
  return `<section class="panel"><div class="head"><h2>Как работает «Всё или ничего»</h2></div><div class="steps">
  <div><h3>12 из 24</h3><p>В каждой комбинации 12 разных чисел. При 0 или 12 совпадениях разыгрывается суперприз. При 1–4 и 8–11 совпадениях предусмотрена выплата, при 5–7 совпадениях приза нет. Совпадения проверяются без учёта порядка.</p></div>
  <div><h3>Обратный набор</h3><p>В нём все 12 чисел, которых нет в исходном. Если один набор дал 3 совпадения, другой даст 9. Их призовые категории всегда одинаковы. Участие обоих наборов в одном тираже удваивает расходы, а шанс попасть в призовую категорию остаётся тем же.</p></div>
  <div><h3>Архив и интервалы</h3><p>Стартовая история с № 181086 от 5 августа 2026 года. Берём завершённые тиражи из <a target="_blank" rel="noopener noreferrer" href="https://www.lotonews.ru/draws/archive/vin">«Лотоновостей»</a>. История «Топ 12х24» НЛОТО ведётся отдельно. Время московское. Кнопка вверху проверяет сайт. Автообновление управляется из трея. Законченные интервалы между появлениями события дают среднюю и рекордную паузу. Пропуски прерывают расчёт.</p></div>
  <div><h3>Прогноз и журнал</h3><p>Метод использует последние 10–500 последовательных тиражей. Сравнение на архиве пересчитывает каждый набор перед проверяемым тиражом. Журнал сохраняет набор в профиле Windows и проверяет его до конца выбранной серии. Засчитываются только тиражи, которые состоялись после записи прогноза по времени компьютера.</p></div>
  <div><h3>Шансы и цена</h3><p>Всего ${n(TOTAL)} равновероятных комбинаций. Для k совпадений подходит C(12, k)² комбинаций. Для 0 или 12 подходят две. Для независимых розыгрышей вероятность события хотя бы один раз за t тиражей равна 1 − (1 − p)ᵗ. Длина паузы и частота в прошлом эту вероятность не меняют.</p></div>
  <div><h3>Два способа расчёта</h3><p>Для архивной проверки используем цену и опубликованную выплату на одного победителя каждого тиража. Для сравнения методов действуют единые условия ×1 от 16.12.2026, без налогов и акций. Выплаты по историческим ценам могут отличаться. Сумма суперприза в модели заранее неизвестна.</p>
  ${table(['Угадано','Выплата ×1','Вероятность'],[0,1,2,3,4,5,6].map(k=>`<tr><td>${k===6?'6':k+' или '+(12-k)}</td><td>${k===0?'Суперприз':money(PAYOUTS[k])}</td><td>${chanceText((k===6?1:2)*HIT_WAYS[k]/TOTAL)}</td></tr>`).join(''))}
  <p>Покупки билетов в приложении нет. Условия и результаты можно сверить по ссылкам под калькулятором.</p></div></div></section>`;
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
    else if(active.length<12)active=[...active,value].sort((a,b)=>a-b);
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
  if(k.draw){openDraw=openDraw===+k.draw?null:+k.draw;render();return;}
  if(k.drawSet)return selectSet(index.get(+k.drawSet).numbers);
  if(k.page){page+=+k.page;render();window.scrollTo(0,0);return;}
  switch(k.action){
    case 'reset':$('period').value='all';page=0;render();break;
    case 'save-prediction':verifyForecast(savePrediction);break;
    case 'forecast-set':selectSet(forecast(sample,windowSize)[method]);break;
    case 'save-set':saveSet();break;
    case 'invert':selectSet(complement(active));break;
    case 'random':selectSet(drawRandom());break;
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
    case 'type':by=el.value;page=0;break;
    case 'sort-numbers':sortNumbers=el.checked;break;
    default:return;
  }
  message('');render();$(el.id)?.focus({preventScroll:true});
});
bindHorizon(()=>horizon,value=>{horizon=value;message('');render();});
const verifyForecast=startArchive('stolotoall',(rows,checked,changed)=>{
  if(!changed)return;
  draws=rows;index=new Map(rows.map(d=>[d.id,d]));cachedTest=null;
  render();
});
