import { analyze, forecast, backtest, evaluateSeries, permutations, SUM_WAYS } from './stoloto3-math.mjs';

import { ticketModes, simulate } from './stoloto3-tickets.mjs';

import { $, money, n, percent, pretty, seriesPercent, pauses, balls, bounded, escapeHtml,
  table, choice, countText, metrics, message, formatClock, horizons, storage,
  bindHorizon,startArchive, initRange, filterDraws } from './stoloto-common.mjs';

const sum = s => +s[0] + +s[1] + +s[2];
const {readSets,persist,readJournal}=storage('fc.stoloto.top3.v1.');
const methods = {frequent:'Частая сумма',rare:'Редкая сумма',fixed13:'Всегда 13',exact:'Тройка по позициям'};
let sets = [...new Set(readSets(x=>typeof x==='string' && /^\d{3}$/.test(x)))];
let journal = readJournal(x=>x && Number.isSafeInteger(x.start) && x.start>0 && x.start<=10000000 && Number.isSafeInteger(x.horizon) && bounded(x.horizon,1,1000)
  && typeof x.method==='string' && Object.hasOwn(methods,x.method) && Number.isFinite(x.created) && x.created>0 && x.created<8640000000000000
  && Number.isSafeInteger(x.window) && bounded(x.window,1,10000) && (x.method==='exact'?typeof x.value==='string' && /^\d{3}$/.test(x.value):Number.isInteger(x.value) && bounded(x.value,0,27)));
let draws=[], index=new Map(), sample=[], stats, tab='stats', metric='sum_13', group='groups', horizon=5, windowSize=50;
let activeDigits=sets[0]||'012', page=0, query='', by='all', order='default', method='frequent';
let simulation='exact', latestCheck=null, draft=activeDigits;
const latest=()=>draws.at(-1);

function selectPeriod() {
  sample=filterDraws(draws);
  stats=analyze(sample,{digits:activeDigits,horizon});
  $('selection').textContent=sample.length?`№ ${stats.firstId}–${stats.lastId} · ${countText(sample.length)}${stats.missing?` · пропущено ${stats.missing}`:''}`:'Нет тиражей в этом диапазоне';
}
function render() {
  document.querySelectorAll('[data-tab]').forEach(x=>x.dataset.tab===tab?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));
  $('log-count').textContent=journal.length;
  $('toolbar').hidden=!draws.length || ['log','help'].includes(tab);
  document.querySelector('.ahead').hidden=tab==='archive';
  if(tab==='help') { $('content').innerHTML=help(); return; }
  if(tab==='log') { $('content').innerHTML=journalView();return; }
  if(!draws.length){ $('content').innerHTML='<div class="panel empty"><h2>Архив пока недоступен</h2><p>Проверьте соединение и нажмите «Обновить архив».</p></div>';return; }
  selectPeriod();
  if(!sample.length){ $('content').innerHTML='<div class="panel empty"><h2>Нет данных за выбранный период</h2><button class="flow" data-action="reset">Показать весь архив</button></div>';return; }
  $('content').innerHTML=({stats:analysisView,forecast:forecastView,sets:setsView,archive:archiveView})[tab]();
}
function eventTable(rows) {
  return table(['Событие','Выпало','Частота','Теория','Пауза','Средняя','Рекорд',`За ${countText(horizon)}`],
    rows.map(e=>`<tr class="${e.key===metric?'active':''}"><td><button class="link" data-event="${e.key}">${e.label}</button></td><td>${n(e.hits)}</td><td>${percent(e.frequency)}</td><td>${percent(e.p)}</td><td>${pauses(e)}</td><td>${n(e.average)}</td><td>${n(e.record)}</td><td class="amount">${seriesPercent(e.p,horizon)}</td></tr>`).join(''));
}
function analysisView() {
  const groups={groups:[...Object.values(stats.groups),...Object.values(stats.parity)],sums:stats.sums,positions:stats.positions.flat()};
  const e=Object.values(groups).flat().find(x=>x.key===metric)||stats.sums[13];
  const max=Math.max(...stats.sums.map(x=>Math.max(x.frequency,x.p)))*1.07;
  const bars=stats.sums.map((s,i)=>`<button class="bar" data-event="${s.key}" style="--actual:${s.frequency/max};--theory:${s.p/max}" title="Сумма ${i} · ${s.hits} из ${stats.count} · ${percent(s.frequency)}" aria-label="Сумма ${i}, выпало ${s.hits}" aria-pressed="${s.key===metric}"><i></i><span>${i}</span></button>`).join('');
  const sorted=[...groups[group]];
  if(order!=='default')sorted.sort((a,b)=>(b[order]??-1)-(a[order]??-1));
  return `<div class="grid">
  <section class="panel">
    <div class="head"><h2>Суммы трёх цифр</h2><div class="legend"><span>Частота</span><span>Теория</span></div></div>
    <div class="scroller"><div class="chart">${bars}</div></div>
    <p class="note">Выберите сумму на графике или событие в таблице, чтобы посмотреть его паузы и вероятность.</p>
  </section>
  <section class="panel accent" id="detail">
    <div class="head"><h2>${e.label}</h2><span class="tag">${n(e.hits)} из ${n(stats.count)}</span></div>
    <p class="quiet">${e.lastId?`Последний раз в тираже № ${e.lastId}`:'В выбранном периоде не встречалось'}</p>
    ${metrics([['Частота',percent(e.frequency)],['Теория',percent(e.p)],['Пауза сейчас',pauses(e)],['Рекорд паузы',n(e.record)]])}
    <div class="band"><small>Хотя бы раз за ${countText(horizon)}</small><div class="row"><strong>${seriesPercent(e.p,horizon)}</strong><button class="link push compact" data-action="event-forecast">По тиражам →</button></div></div>
  </section></div>
  <section class="panel"><div class="head"><h2>События и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['default','По порядку'],['hits','По частоте'],['current','По текущей паузе'],['record','По рекорду']],order)}</select></label></div>
  <div class="choices bleed">${[['groups','Повторы и чётность'],['sums','Все суммы'],['positions','Цифры по позициям']].map(([key,title])=>`<button data-group="${key}" aria-pressed="${group===key}" class="${group===key?'selected':''}">${title}</button>`).join('')}</div>
  ${eventTable(sorted)}
  <p class="note">Паузы указаны в тиражах. Знак ≥ означает, что начало паузы находится за границей доступной истории. Рекорд учитывает только завершённые паузы без пропусков.</p></section>`;
}


function eventInfo() {
  const all=[...stats.sums,...Object.values(stats.groups),...Object.values(stats.parity),...stats.positions.flat()];
  return {all,selected:all.find(e=>e.key===metric)||stats.sums[13]};
}
function forecastView() {
  const pred=forecast(sample,windowSize);
  const tested=backtest(sample,{window:windowSize,limit:0});
  const first=stats.lastId+1;
  const target=horizon===1?`№ ${first}`:`№ ${first}–${first+horizon-1}`;
  const replay=first<=latest().id;
  const point=method==='fixed13'?13:pred[method];
  const prob=method==='exact'?.001:SUM_WAYS[point]/1000;
  const {all,selected}=eventInfo();
  const choicePanel=`<div class="head"><h2>${replay?'Исторический расчёт':'Прогноз'} ${target}</h2><span class="tag">${replay?'По выбранному периоду':'После № '+stats.lastId}</span></div>
    <div class="row"><label class="inline">Метод <select id="method">${choice(Object.entries(methods),method)}</select></label>
    <label class="inline">История <select id="window-size">${choice([10,20,30,50,100,200,500].map(v=>[v,countText(v)]),windowSize)}</select></label></div>`;
  const selectedPoint = pred.ready ? `<div class="freqgrid">
    <div><small>Частая сумма</small><b>${pred.frequent}</b>${pred.counts[pred.frequent]} из ${windowSize}</div>
    <div><small>Редкая сумма</small><b>${pred.rare}</b>${pred.counts[pred.rare]} из ${windowSize}</div>
    <div><small>По позициям</small><b class="mono">${pred.exact}</b>точный порядок</div></div>
    <p class="note">Прогноз один на всю серию. Ниже метод проверяется заново перед каждым тиражом. Прошлые частоты не повышают шанс совпадения.</p>`:
    `<p class="notice flow">Доступно подряд ${countText(pred.available)}. Уменьшите историю метода или расширьте период.</p>`;
  const result=pred.ready?`<div class="super">${methods[method]}</div><div class="hero" id="prediction">${method==='exact'?point:'Сумма '+point}</div>
    <p class="muted">Шанс за один тираж по теории · ${percent(prob)}</p>
    <div class="band flow">Хотя бы раз за ${countText(horizon)}<br><strong>${seriesPercent(prob,horizon)}</strong></div>
    ${replay?'<p class="note">Для записи в журнал выберите период, заканчивающийся последним тиражом.</p>':'<button id="save-prediction" class="primary actions" data-action="save-prediction">Записать в журнал</button>'}`:'<p>Для расчёта не хватает непрерывной истории.</p>';
  const rows=[...Object.keys(methods),'random'].map(k=>{
    const sc=tested[k];
    return `<tr class="${method===k?'active':''}"><td>${methods[k]||'Случайная сумма¹'}</td><td>${n(sc.hits)}</td><td>${percent(sc.rate)}</td><td>${n(sc.expected)}</td><td>${percent(sc.expectedRate)}</td></tr>`;
  }).join('');
  return `<div class="grid"><section class="panel">${choicePanel}${selectedPoint}</section>
  <section class="panel accent">${result}</section></div>
  <section class="panel"><div class="head"><h2>Вероятность события</h2><select aria-label="Событие" id="event-choice">${choice(all.map(e=>[e.key,e.label]),selected.key)}</select></div>
  ${horizons(selected.p,horizon)}
  <p class="note">Шанс хотя бы одного появления за серию. У события «${selected.label}» ${selected.ways} из 1 000 возможных троек. Длина паузы не меняет этот шанс.</p></section>
  <section class="panel"><div class="head"><h2>Проверка на архиве</h2><span class="tag" id="test-count" data-count="${tested.tested}">${countText(tested.tested)}</span></div>
  ${tested.tested?`<p class="sub">С № ${tested.firstId} по № ${tested.lastId}. Для каждой цели брались ${countText(windowSize)} перед ней. Отрезки с пропусками исключены.</p>
  ${table(['Метод','Попаданий','Доля','Ожидалось','Теория'],rows,'id="backtest"')}
  <p class="note">¹ Для случайного выбора берём сумму трёх равновероятных цифр. Показано её математическое ожидание. У частой и редкой сумм учтена вероятность каждого сделанного прогноза. У тройки отдельная цель — все три позиции.</p>`:
  '<p>Нет ни одного полного окна с последующим результатом. Выберите более длинный период.</p>'}
  </section>`;
}
function savePrediction() {
  const pred=forecast(sample,windowSize);
  if(!pred.ready||latest().id!==stats.lastId)return;
  const x={start:stats.lastId+1,horizon,window:windowSize,method,value:method==='fixed13'?13:pred[method],created:Date.now(),checked:latestCheck||null};
  if(journal.some(j=>j.start===x.start&&j.method===method&&j.window===windowSize&&j.horizon===horizon&&j.value===x.value)) {
    message('Такой прогноз уже есть в журнале. Измените метод или период.',true);return;
  }
  const next=[x,...journal];
  if(!persist('journal',next))return;
  journal=next;changeTab('log');message('Прогноз сохранён на этом компьютере. Сверка пройдёт при поступлении тиражей.');
}
let openRecord=null;
function journalRow(x,i){
  const expanded=openRecord===x;
  const {known,hits,late,state,items}=evaluateSeries(index,x,latest()?.id||0,expanded);
  const label={excluded:'Вне проверки',done:'Завершён',gap:'Есть пропуски',partial:'Идёт проверка',waiting:'Ожидание'}[state];
  const verdict={hit:'Совпало',miss:'Не совпало',excluded:'Розыгрыш до записи',gap:'Нет в архиве',waiting:'Ждём тираж'};
  const details=expanded?`<tr><td colspan="7"><div class="series">${table(['Тираж','Дата и время, МСК','Тройка','Сумма','Результат'],
    items.map(({id,draw:d,status})=>`<tr><td>№ ${id}</td><td>${d?pretty(d.date)+' · '+d.time:'—'}</td><td class="mono">${d?.digits||'—'}</td><td>${d?sum(d.digits):'—'}</td><td><span class="tag ${status==='hit'?'ok':''}">${verdict[status]}</span></td></tr>`).join(''))}</div></td></tr>`:'';
  return `<tr><td>${formatClock(x.created)}</td><td>${methods[x.method]}<small class="quiet">История ${x.window}</small></td>
    <td><button class="link" data-record="${i}" aria-expanded="${expanded}">${expanded?'▾':'▸'} ${x.start}${x.horizon>1?'–'+(x.start+x.horizon-1):''}</button></td>
    <td><b>${x.method==='exact'?escapeHtml(x.value):'Σ '+x.value}</b></td><td>${known} из ${x.horizon}${late?`<small class="quiet">Исключено ${late}</small>`:''}</td>
    <td>${known?hits:'—'}</td><td><span class="tag ${hits?'ok':''}">${label}</span></td></tr>${details}`;
}
function journalView() {
  return `<section class="panel"><div class="head"><h2>Журнал прогнозов</h2><button data-tab="forecast" class="primary">К прогнозу</button></div>
  ${journal.length?table(['Записан, МСК','Метод','Тиражи','Прогноз','Проверено','Попаданий','Статус'],journal.map(journalRow).join(''),'id="journal"'):
    '<div class="empty"><h3>Записей пока нет</h3><p>На вкладке «Прогноз» выберите метод и нажмите «Записать в журнал».</p></div>'}
  <p class="note">Нажмите на номера тиражей для подробной проверки серии. Прогноз фиксируется один раз. Засчитываются только тиражи, время которых позже записи. Если архив запаздывал, прошедшие тиражи исключаются. Пропущенные результаты остаются без оценки до загрузки.</p></section>`;
}
function archiveView() {
  const invalid=!/^\d{0,9}$/.test(query);
  const recent=invalid?[]:[...sample].reverse();
  const filtered=recent.filter(d=>{
    const k=new Set(d.digits).size;
    return (by==='all'||(by==='pair'&&k===2)||(by==='triple'&&k===1)||(by==='different'&&k===3))&&
      (!query||d.id.toString()===query||d.digits===query||d.ticket===query||String(sum(d.digits))===query);
  });
  const pages=Math.max(1,Math.ceil(filtered.length/40));page=Math.min(pages-1,Math.max(0,page));
  const html=filtered.slice(page*40,(page+1)*40).map(d=>`<tr data-draw-id="${d.id}"><td><b>№ ${d.id}</b></td><td>${pretty(d.date)} · ${d.time}</td>
    <td><button class="link mono what" data-digits="${d.digits}" title="Проверить комбинацию">${d.digits}</button></td>
    <td>${sum(d.digits)}</td><td>${['','Три одинаковые','Пара','Все разные'][new Set(d.digits).size]}</td><td class="mono">${d.ticket||'—'}</td></tr>`).join('');
  return `<section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag">${n(filtered.length)} из ${n(stats.count)}</span></div>
  <div class="row bleed"><input id="search" aria-label="Поиск по архиву" type="search" ${invalid?'aria-invalid="true" aria-describedby="search-warning"':''} placeholder="№ тиража, тройка или сумма" inputmode="numeric" value="${escapeHtml(query)}">
  <select id="type" aria-label="Повторы">${choice([['all','Все результаты'],['different','Все разные'],['pair','Одна пара'],['triple','Три одинаковые']],by)}</select><button data-action="clear-query" class="compact">Сбросить</button>
  <span class="muted push">Время московское</span></div>
  ${invalid?'<p id="search-warning" class="notice" role="alert">Введите до девяти цифр без разделителей. Для номера первого тура сохраните ведущие нули.</p>':html?table(['Тираж','Дата и время','II тур','Сумма','Цифры','I тур · номер'],html,'id="archive-rows"'):'<p class="empty">Нет подходящих тиражей. Проверьте период и условия поиска.</p>'}
  <div class="pagination row"><button data-page="-1" ${page?'':'disabled'}>← Новее</button><span>${page+1} из ${pages}</span>
  <button data-page="1" ${page+1<pages?'':'disabled'}>Старше →</button></div>
  <p class="note">Нажмите на тройку, чтобы проверить её по всему выбранному периоду. Для поиска номера первого тура укажите все девять цифр, включая нули.</p></section>`;
}


function setsView() {
  const d=activeDigits;
  const variants=permutations(d);
  const modes=ticketModes(d);
  if(!modes.some(m=>m.key===simulation))simulation='exact';
  const sim=simulate(sample,d,simulation);
  const hits=new Map();
  for(const row of sample)hits.set(row.digits,1+(hits.get(row.digits)||0));
  const saved=sets.map(s=>`<tr class="${s===d?'active':''}"><td><button class="link mono what" data-digits="${s}">${s}</button></td><td>${sum(s)}</td><td>${n(hits.get(s)||0)}</td><td>${n(permutations(s).reduce((a,v)=>a+(hits.get(v)||0),0))}</td><td><button class="link danger" data-remove="${s}" aria-label="Удалить ${s}">Удалить</button></td></tr>`).join('');
  return `<div class="grid equal"><section class="panel">
  <div class="head"><h2>Проверить тройку</h2><span class="tag">От 000 до 999</span></div>
  <form id="digits-form" class="row"><input class="numbers" id="digits" aria-label="Три цифры" type="text" inputmode="numeric" pattern="[0-9]{3}" required title="Введите ровно три цифры" value="${escapeHtml(draft)}">
    <button class="primary" type="submit">Проверить</button><button type="button" data-action="save-set" ${sets.includes(d)&&draft===d?'disabled':''}>${sets.includes(d)&&draft===d?'Сохранено':'Сохранить'}</button></form>
  <h3 class="flow" id="combination">${d} · сумма ${sum(d)}</h3>
  ${metrics([['Точно по порядку',`${n(stats.exact.hits)} из ${n(stats.count)}`],['В любом порядке',`${n(stats.any.hits)} из ${n(stats.count)}`],['Пауза точной тройки',pauses(stats.exact)],['Пауза с перестановками',pauses(stats.any)]])}
  <p class="sub">Все уникальные перестановки</p><div class="choices">${variants.map(v=>`<button data-digits="${v}" class="mono ${v===d?'selected':''}">${v}</button>`).join('')}</div>
  <p class="note">За ${countText(horizon)} шанс хотя бы одного точного совпадения равен ${seriesPercent(stats.exact.p,horizon)}, с учётом перестановок — ${seriesPercent(stats.any.p,horizon)}.</p>
  </section><section class="panel accent">
  <div class="head"><h2>Расчёт по архиву</h2><span class="tag">II тур · ×1</span></div>
  <label class="inline">Для ${d} <select id="ticket-mode">${choice(modes.map(m=>[m.key,m.label]),simulation)}</select></label>
  <p class="note">Одна и та же комбинация на ${countText(stats.count)}. Стоимость за тираж ${money(sim.cost)}. Выигрыш при совпадении ${escapeHtml(sim.prizes)}.</p>
  ${metrics([['Совпадений',n(sim.hits)],['Расход',money(sim.stake)],['Выплаты',money(sim.won)],['Итог',money(sim.net)]])}
  <div class="band">Вероятность выигрыша за один тираж <strong>${percent(sim.p)}</strong>
  <br>За ${countText(horizon)} хотя бы раз <strong>${seriesPercent(sim.p,horizon)}</strong></div>
  <p class="note">Средняя выплата по теории ${money(sim.expected)} за тираж. Модель использует единые условия на 16.12.2026, без налогов, первого тура и акций.</p>
  </section></div>
  <section class="panel"><div class="head"><h2>Сохранённые комбинации</h2><span class="tag">${sets.length} из 100</span></div>
  ${saved?table(['Тройка','Сумма','Точно','В любом порядке','Действие'],saved,'id="saved-sets"'):'<p class="sub">Введите три цифры и нажмите «Сохранить». Начальные нули сохраняются.</p>'}
  ${saved?`<p class="note">В списке ${sets.length} точных вариантов. Вероятность появления любого из них за один тираж равна ${percent(sets.length/1000)}. Перестановки разных записей могут совпадать.</p>`:''}</section>`;
}
function help() {
  return `<section class="panel"><div class="head"><h2>Как читать результаты «Топ-3»</h2></div>
  <div class="steps">
  <div><h3>Два тура</h3><p>В первом туре сравнивают девятизначный номер билета с выигрышным номером. Он показан в архиве отдельно. Расчёты выполняются для второго тура, где важны три цифры от 000 до 999 и их позиции.</p></div>
  <div><h3>Архив и период</h3><p>История этой версии игры начинается с № 267756. В базу попадают завершённые тиражи из <a href="https://www.lotonews.ru/draws/archive/top-3" target="_blank" rel="noopener noreferrer">архива «Лотоновостей»</a>. Сверить данные можно в <a href="https://www.stoloto.ru/new/top-3/archive" target="_blank" rel="noopener noreferrer">«Столото»</a>. Время московское. Кнопка вверху проверяет сайт, автопроверка управляется через значок в трее. Без интернета доступна сохранённая история.</p></div>
  <div><h3>Частоты и паузы</h3><p>Столбцы показывают долю суммы в выбранном периоде. Короткие горизонтальные линии показывают теорию. Выбранная сумма выделена красным. Пауза — число тиражей без события. Среднее и рекорд учитывают только законченные интервалы между появлениями. Пропуски прерывают расчёт. Знак ≥ показывает нижнюю границу паузы.</p></div>
  <div><h3>Как выбирается прогноз</h3><p>Метод берёт последние подряд идущие тиражи выбранного периода. Частая и редкая суммы определяются среди встретившихся сумм. Тройка собирается из самых частых цифр в каждой позиции. При равенстве выбирается меньшее значение. Для сравнения есть постоянная сумма 13 и теоретический результат случайного выбора.</p></div>
  <div><h3>Проверка по шагам и журнал</h3><p>Для каждого проверяемого тиража метод видит только предшествующую ему историю. В журнале один прогноз фиксируется на всю серию и проверяется при поступлении данных. Время записи берётся с компьютера. Сохранённые тройки и журнал остаются в локальном профиле калькулятора.</p></div>
  <div><h3>Вероятности и выплаты</h3><p>Если цифры независимы и равновероятны, у каждой точной тройки шанс 1 из 1 000. Сумму 13 дают 75 троек. Вероятность хотя бы одного появления события за k независимых тиражей равна 1 − (1 − p)ᵏ. История не меняет вероятность следующего результата. Сумма служит для анализа. Условия ставок приведены в <a href="https://www.stoloto.ru/new/top-3/rules" target="_blank" rel="noopener noreferrer">правилах игры</a>. Покупки билетов в калькуляторе нет.</p></div>
  </div></section>`;
}
function changeTab(key) {
  tab=key;message('');render();window.scrollTo(0,0);
}
function pickDigits(d,save=false) {
  if(!/^\d{3}$/.test(d)){message('Введите три цифры, например 007.',true);$('digits')?.focus();return;}
  draft=activeDigits=d;
  if(save && !sets.includes(d)) {
    if(sets.length>=100){message('Уже сохранено 100 комбинаций. Удалите одну из них.',true);return;}
    const next=[d,...sets];if(!persist('sets',next))return;
    sets=next;
  }
  changeTab('sets');
  if(save)message(`Комбинация ${d} сохранена.`);
}
document.addEventListener('submit',e=>{
  if(e.target.id!=='digits-form')return;
  e.preventDefault();pickDigits($('digits').value);
});
document.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(!btn||btn.disabled)return;
  const k=btn.dataset;
  if(k.tab)return changeTab(k.tab);
  if(k.record!==undefined){const row=journal[Number(k.record)];openRecord=openRecord===row?null:row;render();return;}
  if(k.digits)return pickDigits(k.digits);
  if(k.remove) {
    const next=sets.filter(s=>s!==k.remove);
    if(persist('sets',next)){sets=next;render();message(`Комбинация ${k.remove} удалена.`);}
    return;
  }
  if(k.event){
    const fromChart=btn.classList.contains('bar');
    const scroll=document.querySelector('.chart').parentElement.scrollLeft;
    metric=k.event;render();document.querySelector('.chart').parentElement.scrollLeft=scroll;
    if(!fromChart||$('detail').getBoundingClientRect().top>window.innerHeight)$('detail').scrollIntoView({block:'nearest'});
    return;
  }
  if(k.group){group=k.group;render();return;}
  if(k.page){page+=Number(k.page);render();window.scrollTo(0,0);return;}
  switch(k.action) {
    case 'reset':$('period').value='all';page=0;render();break;
    case 'event-forecast':changeTab('forecast');$('event-choice').focus();break;
    case 'save-prediction':verifyForecast(savePrediction);break;
    case 'save-set':pickDigits($('digits').value,true);break;
    case 'clear-query':query='';by='all';page=0;render();break;
  }
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='digits') {
    draft=el.value;
    const save=document.querySelector('[data-action="save-set"]');
    save.disabled=sets.includes(draft);save.textContent=save.disabled?'Сохранено':'Сохранить';
  }
  if(el.id==='search') {
    const caret=el.selectionStart;query=el.value;page=0;render();
    $('search').focus({preventScroll:true});$('search').setSelectionRange(caret,caret);
  }
});
document.addEventListener('change',e=>{
  const el=e.target;
  switch(el.id){
    case 'period':if(['ids','dates'].includes(el.value))initRange(draws);page=0;break;
    case 'to':case 'from':page=0;break;
    case 'method':method=el.value;break;
    case 'window-size':windowSize=+el.value;break;
    case 'event-choice':metric=el.value;break;
    case 'ticket-mode':simulation=el.value;break;
    case 'sort':order=el.value;break;
    case 'type':by=el.value;page=0;break;
    default:return;
  }
  message('');render();$(el.id)?.focus({preventScroll:true});
});



bindHorizon(()=>horizon,value=>{horizon=value;message('');render();});
const verifyForecast=startArchive('stoloto3',(rows,checked,changed)=>{
  latestCheck=checked;
  if(!changed)return;
  draws=rows;
  index=new Map(draws.map(d=>[d.id,d]));
  render();
});
