import {$,money,n,percent,pretty,pauses,escapeHtml as esc,table,choice,countText,metrics,
  message,formatClock,storage,bindHorizon,startArchive} from './stoloto-common.mjs';
import {METHODS,WINDOW,stamp,seriesKey,groupDraws,validPair,sameFormat,analyze,forecast,
  backtest,checkTicket,quote,historical,journalResults} from './stolotograb-math.mjs';

const {read,persist,readJournal}=storage('fc.stoloto.grab.v1.');
const names={frequent:'Частые цифры',rare:'Редкие цифры',overdue:'Длинные паузы'};
const explanations={
  frequent:'Выше ставим пары с большой суммой частот цифр на своих местах.',
  rare:'Выше ставим пары с меньшей суммой частот цифр на своих местах.',
  overdue:'Выше ставим пары с большей суммой текущих пауз цифр на своих местах.'
};
const numeric=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
const dateOf=d=>pretty(d.date)+' · '+d.time.slice(0,5);
const info=(d,t=1)=>esc(d.prizes?.[t-1]||money(d.payouts[t-1]));
const pair=(value,big=false,actual='')=>{
  const field=s=>big?[...s].map(v=>`<b>${v}</b>`).join(''):s;
  return `<span class="pair${big?' big':''}">${value.split(' ').map((s,i)=>`<span class="${s===actual.split(' ')[i]?'match':''}">${field(s)}</span>`).join(' ')}</span>`;
};
const options=(a,current)=>choice(a.map(([v,x])=>[v,esc(x)]),current);
const groupTitle=g=>`№ ${g.last.id} · ${money(g.last.price)} · ${n(g.last.ticketCount)} билетов · ${g.last.combinations.length} ${g.last.combinations.length===1?'тур':'тура'} · ${countText(g.rows.length)}`;
const rangeLabel=a=>a.length===1?pretty(a[0].date):pretty(a[0].date)+' — '+pretty(a.at(-1).date);
let groups=[],draws=[],byId=new Map(),index=new Map(),group=null,selection=[],periodRows=[];
let tab='stats',tour=1,position=0,digit=0,horizon=3,method='frequent',windowSize=WINDOW;
let query='',page=0,expanded=0,archiveMode='all',sort='number',record=-1;
let checkId=0,entries=[],quantity=1;
const validKey=x=>typeof x==='string'&&/^[\d._-]{5,160}$/.test(x);
let sets=read('sets').filter(x=>x&&validKey(x.key)&&Array.isArray(x.pairs)&&numeric(x.pairs.length,1,4)&&
  x.pairs.every(v=>v===null||validPair(v))&&x.pairs.some(validPair)&&Number.isSafeInteger(x.drawId)).slice(0,100);
let journal=readJournal(x=>x&&validKey(x.key)&&validPair(x.pair)&&METHODS.includes(x.method)&&
  numeric(x.created,1,8500000000000000)&&numeric(x.window,1,10000)&&numeric(x.tour,1,4)&&numeric(x.horizon,1,100)&&
  typeof x.after==='string'&&/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(x.after),300);
function defaults(groupChanged=true){
  position=0;digit=0;checkId=0;entries=[];
  if(groupChanged)tour=1;
}
function chooseGroup(g,t=1){
  group=g;tour=t;defaults(false);$('series').value=g.key;
}
function initRanges(reset=false){
  const type=$('period').value,dates=type==='dates';
  $('ranges').hidden=!['dates','ids'].includes(type);
  if(!draws.length||$('ranges').hidden)return;
  for(const key of ['from','to']){
    const field=$(key);
    field.type=dates?'date':'number';
    field.min=dates?draws[0].date:Math.min(...byId.keys());
    field.max=dates?draws.at(-1).date:Math.max(...byId.keys());
    if(reset)field.value=key==='from'?field.min:field.max;
  }
}
function filter(a){
  const mode=$('period').value;
  if(mode==='dates')return a.filter(d=>(!$('from').value||d.date>=$('from').value)&&(!$('to').value||d.date<=$('to').value));
  if(mode==='ids')return a.filter(d=>(!$('from').value||d.id>=+$('from').value)&&(!$('to').value||d.id<=+$('to').value));
  return mode==='all'?a:a.slice(-Number(mode));
}
function changeTab(next){
  tab=next;message('');render();window.scrollTo(0,0);
}
function render(){
  document.querySelectorAll('nav [data-tab]').forEach(x=>x.dataset.tab===tab?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));
  $('log-count').textContent=journal.length;
  $('toolbar').hidden=!draws.length||['log','help'].includes(tab);
  document.querySelector('.ahead').hidden=tab!=='forecast';
  document.querySelector('.profiles').hidden=tab==='archive';
  document.querySelector('.rounds').hidden=tab==='archive';
  const content=$('content');
  if(tab==='help'||tab==='log'){content.innerHTML=tab==='help'?help():journalView();return;}
  if(!group||!draws.length){content.innerHTML='<section class="panel empty">Чтобы прочитать данные, нажмите «Обновить архив».</section>';return;}
  $('tour').innerHTML=choice(group.last.combinations.map((_,i)=>[i+1,`${i+1} из ${group.last.combinations.length}`]),tour);
  $('tour').disabled=group.last.combinations.length===1;
  initRanges();
  periodRows=filter(draws);
  selection=filter(group.rows);
  const a=tab==='archive'?periodRows:selection;
  $('selection').textContent=a.length?`${countText(a.length)} · ${rangeLabel(a)}${tab==='archive'?' · все серии':' · по времени, МСК'}`:'Нет тиражей в этом диапазоне';
  if(!a.length){
    content.innerHTML='<section class="panel empty"><h2>Нет данных за выбранный период</h2><button data-action="reset">Показать весь период</button></section>';return;
  }
  content.innerHTML=({stats:analysisView,forecast:forecastView,sets:setsView,archive:archiveView})[tab]();
  if(tab==='sets')ticketReport();
}
function context(d){
  return `<div class="series-info"><div class="head"><strong>${info(d,tour)}</strong><span class="tag">Тур ${tour} из ${d.combinations.length}</span></div>
  <div class="sep muted"><span>Билет ${money(d.price)}</span><span>Билетов в выпуске ${n(d.ticketCount)}</span><span>Выигравших ставок ${n(d.participants[tour-1])}</span></div></div>`;
}
function analysisView(){
  const stats=analyze(selection,{tour});
  const d=selection.at(-1),code=d.combinations[tour-1],parts=code.split(' ');
  const p=stats.positions[position],e=p.digits[digit];
  const offset=parts[0].length;
  const tabs=parts.map((s,f)=>`<div class="block"><span class="label">Число ${f+1} · разряд</span><div class="choices">${[...s].map((c,i)=>{
    const j=i+(f?offset:0);return `<button data-pos="${j}" aria-label="Число ${f+1}, разряд ${i+1}" aria-pressed="${position===j}">${i+1}</button>`;
  }).join('')}</div></div>`).join('');
  const max=Math.max(...p.digits.map(x=>x.hits),1);
  const tiles=p.digits.map(x=>`<button class="cell" aria-pressed="${e===x}" data-event="digit_${x.digit}" title="Цифра ${x.digit} · ${x.hits} из ${stats.count}"><b>${x.digit}</b><span>${percent(x.frequency)}</span><i style="width:${100*x.hits/max}%"></i></button>`).join('');
  const trail=selection.slice(-40).map(r=>{
    const yes=+r.combinations[tour-1].replace(' ','')[position]===digit;
    return `<i class="${yes?'yes':''}" title="№ ${r.id} · ${r.combinations[tour-1]}"></i>`;
  }).join('');
  const digits=p.digits.slice();
  if(sort!=='number')digits.sort((a,b)=>(b[sort]??-1)-(a[sort]??-1));
  const rows=digits.map(x=>`<tr class="${x===e?'active':''}"><td><button class="link" data-event="digit_${x.digit}">Цифра ${x.digit}</button></td><td>${n(x.hits)}</td><td>${percent(x.frequency)}</td><td>${pauses(x)}</td><td>${n(x.average)}</td><td>${n(x.record)}</td><td>${x.lastId?`<button class="link" data-draw="${x.lastId}">№ ${x.lastId}</button>`:'—'}</td></tr>`).join('');
  return `<div class="grid"><section class="panel"><div class="head"><h2>Частота цифр по позициям</h2><span class="tag">${countText(stats.count)}</span></div>
    <div class="row position-tabs">${tabs}<div class="field-label push"><small>Последняя пара · № ${d.id}</small>${pair(code)}</div></div>
    <div class="heat">${tiles}</div>
    ${context(d)}
    <p class="note">В серии ${countText(group.rows.length)} с одинаковыми условиями. В архиве можно выбрать другую серию по названию приза или номеру тиража.</p>
    </section>
    <section class="panel accent" id="detail"><div class="head"><h2>Цифра ${digit}</h2><span class="tag">Число ${p.field} · разряд ${p.place}</span></div>
    <p class="quiet">${e.lastId?`Последний раз в тираже № ${e.lastId}`:'В выбранном периоде не встречалась'}</p>
    ${metrics([['Появлений',n(e.hits)],['Частота',percent(e.frequency)],['Текущая пауза',pauses(e)],['Рекорд паузы',n(e.record)]])}
    <div class="band"><small>По времени · ${countText(Math.min(40,stats.count))} · новые справа</small><div class="trail">${trail}</div>
    <p class="note">Цветом отмечены появления цифры на выбранном месте.</p>
    <div class="row flow"><strong>${n(stats.distinct)} из ${n(stats.count)}</strong><button class="link compact push" data-tab="forecast">К прогнозу →</button></div><small>Различных пар в этом туре</small></div></section></div>
    <section class="panel"><div class="head"><h2>Паузы и частоты</h2>
    <label class="inline">Сортировка <select id="sort">${choice([['number','По цифре'],['hits','По частоте'],['current','По паузе'],['record','По рекорду']],sort)}</select></label></div>
    ${table(['Цифра','Выпало','Частота','Пауза','Средняя пауза','Рекорд','Последний тираж'],rows,'id="events"')}
    <p class="note">Пауза измеряется в розыгрышах этой серии. Знак ≥ означает нижнюю границу, если цифра за весь период не выпадала. Среднее и рекорд учитывают только завершённые паузы.</p></section>`;
}
function eligible(){
  return selection.length>=windowSize&&selection.at(-1)?.id===group.last.id&&$('period').value!=='ids';
}
function forecastView(){
  const pred=forecast(selection,{window:windowSize,tour}),test=backtest(selection,{window:windowSize,tour});
  const d=selection.at(-1);
  const rows=METHODS.map(m=>{
    const s=test[m];return `<tr class="${method===m?'active':''}"><td><button class="link" data-method="${m}">${names[m]}</button></td><td>${s.hits}</td><td>${s.first}</td><td>${s.second}</td><td>${n(s.average)}</td><td>${percent(s.accuracy)}</td><td>${money(s.cost)}</td><td>${money(s.prizeValue)}</td></tr>`;
  }).join('');
  const score=test[method];
  return `<div class="grid"><section class="panel"><div class="head"><h2>${eligible()?'Условный прогноз':'Расчёт на выбранном периоде'}</h2><span class="tag">Тур ${tour}</span></div>
  <div class="row"><label class="inline">Метод <select id="method">${choice(Object.entries(names),method)}</select></label>
  <label class="inline">История <select id="window-size">${choice([3,5,10,20,30,50,100,200].map(k=>[k,countText(k)]),windowSize)}</select></label></div>
  ${pred.ready?`<div id="prediction">${pair(pred[method],true)}</div><p class="sub">${explanations[method]} При равной оценке берём меньшую пару. Варианты ограничены парами, уже встречавшимися в окне.</p>
  <div class="row">${eligible()?'<button class="primary" data-action="save-prediction" id="save-prediction">Записать в журнал</button>':'<small>Для записи выберите период по последний тираж серии без фильтра по номерам.</small>'}
  <button data-action="forecast-set">Проверить пару</button></div>
  <p class="note">Одна пара на следующие ${countText(horizon)} этой серии. Дата следующего выпуска с такими условиями неизвестна. Наличие пары в продаже не гарантировано.</p>`:
  `<p class="notice flow">В выборке ${countText(selection.length)}. Для этого метода нужно ${countText(windowSize)}. Уменьшите окно или выберите другую серию.</p>`}
  </section><section class="panel accent"><div class="super">Точные совпадения на архиве</div><div class="hero">${test.tested?score.hits+' из '+test.tested:'Нет проверок'}</div>
  <p class="muted">${names[method]} · обе части пары</p>${context(d)}
  <p class="note">Сравнение показывает поведение метода на прошлых данных. Пары формируются для конкретного выпуска. Частоты не определяют шанс выигрыша.</p></section></div>
  <section class="panel"><div class="head"><h2>Проверка на архиве</h2><span class="tag" id="test-count" data-count="${test.tested}">${countText(test.tested)}</span></div>
  ${test.tested?`<p class="sub">С ${pretty(byId.get(test.firstId).date)} по ${pretty(byId.get(test.lastId).date)}. Для каждой цели брали предыдущие ${countText(windowSize)} этой серии по времени.</p>
  ${table(['Метод','Вся пара','Число 1','Число 2','Цифр в среднем','Доля совпавших цифр','Стоимость','Призы тура'],rows,'id="backtest"')}
  <p class="note">Стоимость рассчитана для одного билета на тираж. Призы — опубликованные денежные эквиваленты только для точных совпадений выбранного тура. Совпадение части пары приза не даёт. Условия отбора известны по итогам розыгрыша.</p>`:'<p class="note">Для первой проверки нужен ещё один подходящий тираж после полного окна.</p>'}
  </section>`;
}

function savePrediction(){
  if(!eligible())return;
  const pick=forecast(selection,{window:windowSize,tour})[method],after=stamp(draws.at(-1));
  const dupe=journal.findIndex(x=>x.key===group.key&&x.tour===tour&&x.method===method&&x.window===windowSize&&
    x.after===after&&x.pair===pick&&x.horizon===horizon);
  if(dupe>=0){record=dupe;changeTab('log');message('Такой прогноз уже есть. Сохранили исходную дату.');return;}
  if(journal.length>=300){message('В журнале 300 записей. Удалите ненужную запись перед добавлением.',true);return;}
  const entry={key:group.key,tour,method,window:windowSize,after,pair:pick,horizon,created:Date.now()};
  const next=[entry,...journal];
  if(!persist('journal',next))return;
  journal=next;record=-1;changeTab('log');message('Пара зафиксирована. Результаты появятся после подходящих розыгрышей.');
}
function journalView(){
  const cards=journal.map((entry,i)=>{
    const g=index.get(entry.key),known=g&&sameFormat(g.last.combinations[entry.tour-1],entry.pair);
    const results=journalResults(known?g.rows:[],entry),done=results.filter(Boolean),opened=i===record;
    const label=known?`${money(g.last.price)} · ${n(g.last.ticketCount)} бил. · тур ${entry.tour}`:'Серия недоступна в этом архиве';
    const rows=opened?results.map((r,j)=>r?
      `<tr><td>${j+1}</td><td>№ ${r.row.id}</td><td>${dateOf(r.row)}</td><td>${pair(r.row.combinations[entry.tour-1],false,entry.pair)}</td><td>${r.exact?'Совпала вся пара':r.first?'Только первое':r.second?'Только второе':'Нет совпадения'}</td></tr>`:
      `<tr><td>${j+1}</td><td colspan="4">Ожидание тиража с теми же условиями</td></tr>`).join(''):'';
    return `<article class="record-card"><div class="head"><div class="row">${pair(entry.pair)}
      <span>${names[entry.method]} · окно ${entry.window}</span></div><small>${formatClock(entry.created)} МСК</small></div>
      <div class="row"><small>${label}</small><span class="tag">Совпало ${done.filter(r=>r.exact).length}</span>
      <button class="link push" data-record="${i}" aria-expanded="${opened}">${opened?'Свернуть':'Проверено '+done.length+' из '+entry.horizon+' ↓'}</button>
      <button class="link danger" data-delete="${i}">Удалить</button></div>
      ${opened?`<div class="series">${table(['Шаг','Тираж','Дата, МСК','Пара','Результат'],rows)}</div>`:''}</article>`;
  }).join('');
  return `<section class="panel" id="journal"><div class="head"><h2>Журнал прогнозов</h2><span class="tag">${journal.length} из 300</span></div>
  <p class="sub">Сначала новые записи. Проверка учитывает только розыгрыши после фиксации прогноза в той же серии и том же туре. Запись хранится на этом устройстве.</p>
  ${cards||'<div class="empty"><h3>Прогнозов пока нет</h3><button class="flow primary" data-tab="forecast">Открыть прогноз</button></div>'}</section>`;
}
function formValues(){
  const d=byId.get(checkId);
  return d.combinations.map((example,i)=>{
    const [a,b]=entries[i]||['',''];
    const value=a+' '+b;
    return sameFormat(value,example)?value:null;
  });
}
function setsView(){
  const d=selection.find(row=>row.id===checkId)||selection.at(-1);
  checkId=d.id;
  const lines=d.combinations.map((example,i)=>{
    const [a,b]=example.split(' '),values=entries[i]||['',''];
    const field=(k,size)=>`<label><small>Число ${k+1}</small><input type="text" class="code" inputmode="numeric" autocomplete="off" placeholder="${'0'.repeat(size)}" maxlength="${size}" data-round="${i}" data-part="${k}" id="ticket-${k?'second':'first'}${i===tour-1?'':'-'+(i+1)}" value="${esc(values[k])}"></label>`;
    return `<div class="line"><b>Тур ${i+1}</b>${field(0,a.length)}${field(1,b.length)}<div class="ticket-result" id="round-${i}"></div></div>`;
  }).join('');
  const saved=sets.map((x,i)=>{
    const g=index.get(x.key);
    const ok=g&&g.last.combinations.length===x.pairs.length&&x.pairs.every((v,k)=>v==null||sameFormat(v,g.last.combinations[k]));
    return `<tr><td>№ ${x.drawId}</td><td>${x.pairs.map((v,k)=>v?`<small>${k+1}.</small> ${pair(v)}`:'').join(' ')}</td><td>${ok?money(g.last.price):'—'}</td><td><button class="link" data-open-set="${i}" ${ok?'':'disabled'}>Открыть</button></td><td><button class="link danger" data-remove-set="${i}">Удалить</button></td></tr>`;
  }).join('');
  return `<div class="grid"><section class="panel"><div class="head"><h2>Проверка билета</h2>
  <label class="inline">Тираж <select id="ticket-draw">${choice(selection.slice().reverse().map(r=>[r.id,`№ ${r.id} · ${dateOf(r)}`]),checkId)}</select></label></div>
  <p class="sub">Перенесите обе части каждой пары с билета вместе с нулями. Туры проверяются раздельно. Для другого выпуска найдите его в архиве.</p>
  <div id="ticket-rows">${lines}</div>
  <div class="row actions"><button data-action="save-set" class="primary" disabled>Сохранить билет</button>
    <button data-action="example">Заполнить результатом</button><button class="link" data-action="clear-set">Очистить</button></div>
    <p class="note"><a href="https://www.stoloto.ru/check-ticket/spec" target="_blank" rel="noopener noreferrer">Официальная проверка билета ↗</a></p></section>
  <section class="panel accent"><div class="head"><h2>Итог по № ${d.id}</h2><span class="tag">${money(d.price)}</span></div>
  <div id="ticket-result" role="status"></div><div class="band flow"><label class="inline">Билетов <input id="series-count" type="number" min="1" max="${d.ticketCount}" value="${quantity}"></label>
  <div class="budget flow" id="series-cost"></div><small>Стоимость при цене этого тиража. Верхняя граница — весь выпуск.</small></div></section></div>
  <section class="panel" id="comparison"></section>
  <section class="panel" id="saved-sets"><div class="head"><h2>Сохранённые билеты</h2><span class="tag">${sets.length} из 100</span></div>
  ${saved?table(['Тираж','Туры и пары','Билет','',''],saved):'<p class="sub">Можно сохранить одну пару или сразу все туры билета.</p>'}</section>`;
}
function budget(){
  const d=byId.get(checkId),x=+$('series-count').value;
  const valid=numeric(x,1,d.ticketCount);
  if(valid)quantity=x;
  $('series-cost').textContent=valid?money(quote(x,d.price).cost):`От 1 до ${n(d.ticketCount)} билетов`;
}
function ticketReport(){
  budget();
  const d=byId.get(checkId),values=formValues();
  const result=checkTicket(d,values);
  let broken=false;
  result.rounds.forEach((m,i)=>{
    const started=entries[i]?.some(Boolean);
    const incomplete=started&&!m;broken||=!!incomplete;
    $('round-'+i).innerHTML=`${pair(d.combinations[i],false,values[i]||'')}<small>${!m?(incomplete?'Проверьте число цифр':'Результат тиража'):m.exact?'Пара совпала · '+money(d.payouts[i]):m.first?'Совпало первое число':m.second?'Совпало второе число':'Пара не совпала'}</small>`;
  });
  const repeat=sets.some(x=>x.key===group.key&&x.drawId===checkId&&JSON.stringify(x.pairs)===JSON.stringify(values));
  const btn=document.querySelector('[data-action=save-set]');
  btn.disabled=!result.checked||broken||repeat||sets.length>=100;
  btn.textContent=repeat?'Уже сохранён':sets.length>=100?'Список заполнен':'Сохранить билет';
  $('ticket-result').innerHTML=`<div class="hero">${result.amount==null?'—':money(result.amount)}</div>
  <p class="sub">${result.amount==null?'Для общего итога заполните все туры.':'Сумма эквивалентов по полным совпадениям.'}</p>
  ${metrics([['Проверено туров',result.checked+' из '+values.length],['Полных совпадений',result.exact]])}
  <p class="note">Отдельные цифры и одно число из пары не дают выигрыша. Окончательный результат подтверждает оператор.</p>`;
  const rows=values.map((v,i)=>{
    if(!v)return '';
    const h=historical(selection,v,{tour:i+1});
    return `<tr><td>${i+1}</td><td>${pair(v)}</td><td>${h.hits}</td><td>${h.first}</td><td>${h.second}</td><td>${percent(h.accuracy)}</td><td>${money(h.prizeValue)}</td></tr>`;
  }).join('');
  $('comparison').innerHTML=`<div class="head"><h2>Совпадения в серии</h2><span class="tag">${countText(selection.length)}</span></div>
  ${rows?table(['Тур','Пара','Оба числа','Первое','Второе','Доля совпавших цифр','Призы тура'],rows,'id="distribution"'):'<p class="sub">Введите пару для сравнения с архивом.</p>'}
  <p class="note">Это проверка одной и той же пары по прошлым результатам. Такие билеты могли отсутствовать в продаже.</p>`;
}
function saveSet(){
  const pairs=formValues();
  if(!pairs.some(Boolean)||document.querySelector('[data-action=save-set]').disabled)return;
  const next=[{drawId:checkId,key:group.key,pairs},...sets];
  if(!persist('sets',next))return;
  sets=next;render();message('Билет сохранён на этом устройстве.');
}
function openTicket(d,t=1){
  chooseGroup(index.get(seriesKey(d)),t);
  $('period').value='all';checkId=d.id;quantity=1;
  changeTab('sets');
}
function archiveView(){
  return `<section class="panel"><div class="head"><h2>Архив по времени розыгрыша</h2>
  <div class="row"><input id="search" aria-label="Номер тиража, дата, пара или приз" placeholder="№ тиража, дата, пара или приз" type="search" value="${esc(query)}">
  <select id="archive-filter" aria-label="Состав архива">${choice([['all','Все серии'],['current','Выбранная серия'],['1','Один тур'],['2','Два тура'],['3','Три тура'],['4','Четыре тура']],archiveMode)}</select>
  <button class="compact" data-action="clear-query">Сбросить</button></div></div>
  <p class="sub">Сначала последние по времени. Тираж с меньшим номером может пройти позже. Откройте строку для просмотра всех туров.</p>
  <div id="archive-result">${archiveResults()}</div></section>`;
}
function archiveResults(){
  const q=query.toLocaleLowerCase('ru').replace(/^№\s*/,'').trim();
  const idOnly=/^\d+$/.test(q);
  const a=periodRows.filter(d=>(archiveMode==='all'||(archiveMode==='current'?seriesKey(d)===group.key:d.combinations.length===+archiveMode))&&
    (!q||(idOnly?String(d.id)===q:[d.date,pretty(d.date),...d.combinations,...(d.prizes||[])].some(s=>String(s).toLocaleLowerCase('ru').includes(q))))).reverse();
  const size=25,pages=Math.ceil(a.length/size);
  page=Math.min(page,Math.max(0,pages-1));
  if(!a.length)return '<p class="empty">Тиражей по запросу нет. Проверьте период и условия поиска.</p>';
  const rows=a.slice(page*size,(page+1)*size).map(d=>{
    const open=expanded===d.id;
    const extra=open?`<tr><td colspan="7" class="extra">
      ${table(['Тур','Пара','Приз','На выигрыш','Выигрышей'],d.combinations.map((c,i)=>`<tr><td>${i+1}</td><td>${pair(c)}</td><td class="prize">${info(d,i+1)}</td><td>${money(d.payouts[i])}</td><td>${n(d.participants[i])}</td></tr>`).join(''))}
      <div class="row flow"><span class="muted">Выпуск ${n(d.ticketCount)} билетов</span><button class="compact" data-select-series="${d.id}">Анализ серии</button><button data-ticket="${d.id}" class="primary compact">Проверить билет</button></div></td></tr>`:'';
    return `<tr data-draw-id="${d.id}" class="${open?'active':''}"><td><button class="link" data-expand="${d.id}" aria-expanded="${open}">№ ${d.id} ${open?'−':'+'}</button></td><td>${dateOf(d)}</td><td>${money(d.price)}</td><td>${d.combinations.length}</td><td>${pair(d.combinations[0])}</td><td class="prize">${info(d)}</td><td><button class="link" data-ticket="${d.id}">Проверить</button></td></tr>${extra}`;
  }).join('');
  return `<div class="scroller"><table><thead><tr>${['Тираж','Дата, МСК','Цена','Туров','Пара первого тура','Приз первого тура','Билет'].map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody id="archive-rows">${rows}</tbody></table></div>
  <div class="row pagination"><span class="muted">${countText(a.length)}</span><button class="compact" data-action="prev" ${!page?'disabled':''}>Назад</button><small id="page-count">${page+1} / ${pages}</small><button class="compact" data-action="next" ${page+1>=pages?'disabled':''}>Далее</button></div>`;
}

function help(){
  return `<section class="panel"><div class="head"><h2>Как читать результаты «ХочуСхвачу»</h2><span class="tag">Специгра · тиражная версия</span></div>
  <div class="help-grid">
  <section><h3>Билет и туры</h3><p>В одном розыгрыше от одного до четырёх туров. Каждый тур относится к своей паре. Для проверки перенесите обе части в том же порядке и с тем же числом цифр, включая нули слева. Например, в № 3871 опубликовано 055 и 15. Один и тот же результат может встретиться в разных турах.</p></section>
  <section><h3>Почему тиражи идут не по номерам</h3><p>Продажи разных выпусков идут параллельно. Все записи упорядочены по дате и времени Москвы. Номер помогает найти розыгрыш, но не показывает, какой из тиражей был раньше.</p></section>
  <section><h3>Серии для сравнения</h3><p>В одну серию входят тиражи с одинаковой ценой билета, размером выпуска, числом туров, длинами обеих частей, числом выигравших ставок и суммой на одну ставку в каждом туре. Это группировка по опубликованным данным. Полный список допустимых пар каждого выпуска неизвестен.</p></section>
  <section><h3>Разряды и паузы</h3><p>Разряды нумеруются слева направо отдельно внутри каждого числа. Выберите разряд, затем цифру. Паузы считаются по подходящим розыгрышам серии в пределах периода. При выборе последних тиражей период применяется к серии, в архиве — ко всем розыгрышам.</p></section>
  <section><h3>Условный прогноз</h3><p>Метод выбирает пару из предыдущего окна этой серии. У частых и редких суммируются частоты цифр на своих местах, у пауз — число розыгрышей с последнего появления каждой цифры на своём месте. Сравнение на архиве пересчитывает вариант перед каждой целью. Другие туры для оценки цифр не используются.</p></section>
  <section><h3>Границы расчёта</h3><p>Цены, набор призов и число победителей в будущих выпусках могут отличаться. Подбор по прошлым условиям не предсказывает появление новой серии и не повышает шансы. Приз в таблице — опубликованный денежный эквивалент. Проверяйте право на выигрыш у оператора.</p></section>
  <section><h3>Журнал и билеты</h3><p>Запись фиксирует одну пару на выбранное число будущих розыгрышей той же серии. Учитываются результаты строго после времени записи и последнего известного тиража. Для правильной проверки важны часы компьютера. Пары и журнал хранятся локально. Номера квитанций и личные данные не нужны.</p></section>
  <section><h3>Официальные источники</h3><p>Тиражные «ХочуСхвачу» и «Специгра» — названия «ВГЛ 5 Спорт», алгоритм № 3. Моментальная игра с тем же названием в этот архив не входит.</p>
  <p><a target="_blank" rel="noopener noreferrer" href="https://www.stoloto.ru/spec/archive/">Архив Столото</a> · <a target="_blank" rel="noopener noreferrer" href="https://www.lotonews.ru/draws/archive/spec">Лотоновости</a> · <a target="_blank" rel="noopener noreferrer" href="https://www.lotonews.ru/legal/">Описание туров</a> · <a target="_blank" rel="noopener noreferrer" href="https://vgl-sport.ru/spec">Оператор АО «ГСЛ»</a></p></section>
  </div></section>`;
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button||button.disabled||button.id==='theme'||button.id==='refresh')return;
  const x=button.dataset;
  if(x.tab)return changeTab(x.tab);
  if(x.pos!=null){position=+x.pos;render();return;}
  if(x.event){digit=+x.event.slice(6);render();return;}
  if(x.method){method=x.method;render();return;}
  if(x.record!=null){record=record===+x.record?-1:+x.record;render();return;}
  if(x.delete!=null){
    const next=journal.filter((_,i)=>i!==+x.delete);
    if(persist('journal',next)){journal=next;record=-1;render();}return;
  }
  if(x.openSet!=null){
    const item=sets[+x.openSet],g=index.get(item.key);
    if(!g)return;
    $('period').value='all';chooseGroup(g);quantity=1;checkId=item.drawId;
    entries=item.pairs.map(v=>v?v.split(' '):['','']);render();return;
  }
  if(x.removeSet!=null){
    const next=sets.filter((_,i)=>i!==+x.removeSet);
    if(persist('sets',next)){sets=next;render();}return;
  }
  if(x.ticket)return openTicket(byId.get(+x.ticket));
  if(x.draw){query=x.draw;expanded=+x.draw;archiveMode='all';page=0;$('period').value='all';return changeTab('archive');}
  if(x.selectSeries){chooseGroup(index.get(seriesKey(byId.get(+x.selectSeries))));$('period').value='all';quantity=1;return changeTab('stats');}
  if(x.expand){expanded=expanded===+x.expand?0:+x.expand;$('archive-result').innerHTML=archiveResults();return;}
  switch(x.action){
    case 'save-prediction':return verifyForecast(savePrediction);
    case 'forecast-set':{
      const pred=forecast(selection,{window:windowSize,tour});
      if(!pred.ready)return;
      entries=[];entries[tour-1]=pred[method].split(' ');checkId=selection.at(-1).id;
      changeTab('sets');message('Показана условная пара. Проверка относится к выбранному прошлому тиражу.');return;
    }
    case 'example':entries=byId.get(checkId).combinations.map(c=>c.split(' '));render();message('Показаны фактические результаты тиража для примера.');return;
    case 'clear-set':entries=[];render();message('');return;
    case 'save-set':return saveSet();
    case 'reset':$('period').value='all';page=0;render();return;
    case 'clear-query':query='';archiveMode='all';page=0;expanded=0;render();return;
    case 'next':page++;break;
    case 'prev':page=Math.max(0,page-1);break;
    default:return;
  }
  $('archive-result').innerHTML=archiveResults();$('search').scrollIntoView({block:'center'});
});
document.addEventListener('change',event=>{
  const el=event.target,v=el.value;
  switch(el.id){
    case 'series':chooseGroup(index.get(v));quantity=1;break;
    case 'tour':tour=+v;position=0;digit=0;break;
    case 'period':page=0;initRanges(true);break;
    case 'from':case 'to':page=0;break;
    case 'method':method=v;break;
    case 'window-size':windowSize=+v;break;
    case 'sort':sort=v;break;
    case 'ticket-draw':checkId=+v;break;
    case 'archive-filter':archiveMode=v;page=0;expanded=0;break;
    default:return;
  }
  message('');render();
});
document.addEventListener('input',event=>{
  const el=event.target;
  if(el.id==='search'){query=el.value;page=0;expanded=0;$('archive-result').innerHTML=archiveResults();return;}
  if(el.id==='series-count'){budget();return;}
  if(el.dataset.round!=null){
    const i=+el.dataset.round;
    entries[i]??=['',''];
    entries[i][+el.dataset.part]=el.value;
    el.setAttribute('aria-invalid',String(!!el.value&&!/^\d+$/.test(el.value)));
    message('');ticketReport();
  }
});
bindHorizon(()=>horizon,value=>{horizon=value;message('');render();});
const verifyForecast=startArchive('stolotograb',(rows,updatedAt,changed)=>{
  if(!rows.length){render();return;}
  if(changed){
    const oldKey=group?.key;
    groups=groupDraws(rows);
    draws=rows.slice().sort((a,b)=>stamp(a).localeCompare(stamp(b)));
    index=new Map(groups.map(g=>[g.key,g]));byId=new Map(draws.map(d=>[d.id,d]));
    group=index.get(oldKey)||groups.find(g=>g.rows.length>WINDOW)||groups[0];
    if(group.key!==oldKey){defaults();quantity=1;}
    $('series').innerHTML=options(groups.map(g=>[g.key,groupTitle(g)]),group.key);
  }
  const last=draws.at(-1),[one,two]=last.combinations[0].split(' ');
  $('latest-digits').innerHTML=[...one].map(x=>`<b>${x}</b>`).join('')+'<span>·</span>'+[...two].map(x=>`<b class="second">${x}</b>`).join('');
  $('latest-digits').title='Первый тур · '+last.combinations.join(' / ');
  $('latest-draw').textContent=`№ ${last.id} · тур 1 из ${last.combinations.length}`;
  $('latest-draw').dataset.drawId=$('archive-state').dataset.latest=last.id;
  $('last-time').textContent=dateOf(last)+' МСК';
  initRanges();
  if(changed)render();
});
