import { $,money,n,percent,pretty,chance,pauses,escapeHtml,table,choice,countText,metrics,
  message,formatClock,horizons,storage,bindHorizon,startArchive,initRange,filterDraws } from './stoloto-common.mjs';
import { PRICE,FIXED,tariff,typicalColumns,MULTIPLIERS,METHODS,LINES,positions,quote,analyze,forecast,backtest,historical,
  validTicket,sampleTicket,outcome,lineProbability,frameProbability } from './stolotoring-math.mjs';

const {read,persist,readJournal}=storage('fc.stoloto.ring.v1.');
const titles={frequent:'Частые',rare:'Редкие',overdue:'Длинные паузы'};
const opts=a=>a.map(v=>[v,v]);
const range=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Math.round(Number(v)||lo)));
const equal=(a,b)=>a.join()===b.join();
const empty=()=>Array(24).fill(null);
const rate=p=>p&&p<.001?p.toLocaleString('ru-RU',{style:'percent',maximumSignificantDigits:4}):percent(p);
const ids=x=>x.start+(x.horizon>1?'–'+(x.start+x.horizon-1):'');
const limits=d=>d.rounds?d.rounds.slice(1).join(' · '):'Нет границ туров';
const format=d=>d.numbers.length+'/'+(d.rounds?.join('/')||'');
const finalPrice=()=>draws.at(-1)?.price??PRICE;
let sets=read('sets').filter(validTicket).slice(0,100);
let journal=readJournal(x=>x&&validTicket(x.numbers)&&METHODS.includes(x.method)&&range(x.window,1,10000)&&
  range(x.start,1,1e8)&&range(x.horizon,1,1000)&&range(x.created,1,8640000000000000),300);
let draws=[],index=new Map(),sample=[],stats,tab='stats',statKey='',cached=null,selected=0,sort='hits',horizon=5;
let method='frequent',windowSize=50,active=sets[0]?.slice()||empty(),query='',roundFilter='',moveFilter=0,page=0,openId=null,step=0;
let expanded=null,tickets=1,mult=1,series=1,paste='',pasteOpen=false,matchedKey='',matchedStats;
const nextId=()=>draws.at(-1).id+1;
let finance='archive';
function financeView(){
  return `<div class="ring-mode"><label class="inline">Выплаты <select id="finance">${choice([['archive','Архив ×1'],['fixed','Фиксированные призы ×1']],finance)}</select></label>
    <p class="sub">${finance==='fixed'?'Для тиражей № 1–135 без победителей в категории подставляем фиксированный приз за линию. За рамку сумму не назначаем.':'В расчёте используются выплаты на одного победителя. Если сумма отсутствует, общий итог остаётся неизвестным.'}</p></div>`;
}
const comparison=()=>finance==='fixed'?sample.map(tariff):sample;
function payoutGuide(){
  return `<section class="panel x-gap ring-scale"><div class="head"><h2>За первую линию</h2><span class="tag">Один билет ×1</span></div>
    <div class="x-formats">${['1–5','6–10','11–25','26–35'].map((moves,i)=>`<span>Ходы ${moves} · <strong>${money(FIXED[i+1])}</strong></span>`).join('')}</div>
    <p class="sub">Срок рамки — 28-й ход по базовым правилам. Для суперприза нужно первенство. Границы туров и срок рамки каждого розыгрыша указаны в архиве.</p></section>`;
}
function changeTab(next){
  tab=next;message('');render();window.scrollTo(0,0);
}
function render(){
  document.querySelectorAll('nav [data-tab]').forEach(x=>x.dataset.tab===tab?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));
  $('log-count').textContent=journal.length;
  $('toolbar').hidden=!draws.length||['log','help'].includes(tab);
  if(tab==='help'){$('content').innerHTML=help();return;}
  if(tab==='log'){$('content').innerHTML=logView();return;}
  if(!draws.length){$('content').innerHTML='<p class="empty">Архив не загружен.</p>';return;}
  const type=$('period').value;
  if(['latest-price','format'].includes(type)){
    const key=type==='format'?format:d=>d.price;
    let i=draws.length-1;
    while(i&&key(draws[i-1])===key(draws[i])&&draws[i-1].id===draws[i].id-1)i--;
    sample=draws.slice(i);$('ranges').hidden=true;
  }else sample=filterDraws(draws);
  if(!sample.length){$('selection').textContent='Нет тиражей в этом диапазоне';$('content').innerHTML='<p class="empty">Проверьте границы периода.</p>';return;}
  const key=[sample[0].id,sample.at(-1).id,sample.length].join('/');
  if(statKey!==key){stats=analyze(sample);statKey=key;cached=null;matchedKey='';page=0;openId=null;moveFilter=0;}
  $('selection').textContent=`№ ${stats.firstId}–${stats.lastId} · ${countText(stats.count)}${stats.missing?' · пропущено '+stats.missing:''}`;
  $('content').innerHTML=({stats:analysisView,forecast:forecastView,sets:setsView,archive:archiveView})[tab]();
}
function board(ticket,seen=[],id=''){
  const hits=new Set(seen),line=new Set(LINES.filter(l=>l.every(i=>hits.has(ticket[i]))).flat());
  return `<div class="x-board" ${id?'id="'+id+'"':''} aria-label="Билет по строкам с пропуском центра">${ticket.map((v,i)=>
    (i===12?'<i class="center" aria-label="Свободный центр">★</i>':'')+`<b class="${line.has(i)?'line':hits.has(v)?'hit':''}">${v}</b>`).join('')}</div>`;
}
function missingNote(sc){
  return sc.missing?`<p class="notice">Неполные данные по ${n(sc.missing)} тиражам. Учтённые выплаты за линии — ${money(sc.confirmed)}. Сумма за рамку требует проверки у оператора.</p>`:'';
}
function analysisView(){
  const d=sample.at(-1),v=stats.numbers[selected],moves=d.numbers.length;
  const tiles=stats.numbers.map((x,i)=>`<button class="cell" data-num="${i}" aria-pressed="${i===selected}" title="Число ${x.value} · ${x.hits} из ${sample.length} · пауза ${pauses(x)}"><b>${x.value}</b><span>${String(Math.round(1000*x.rate)/10).replace('.',',')}%</span><i style="width:${100*x.rate}%"></i></button>`).join('');
  const ranked=stats.numbers.slice();
  if(sort!=='value')ranked.sort((a,b)=>(b[sort]??-1)-(a[sort]??-1)||a.value-b.value);
  const rows=ranked.map(x=>`<tr class="${x===v?'active':''}"><td><button class="link" data-event="${x.value-1}">${x.value}</button></td><td>${n(x.hits)}</td><td>${percent(x.rate)}</td><td>${n(x.early)}</td><td>${n(x.average)}</td><td>${pauses(x)}</td><td>${n(x.record)}</td><td>${x.lastId??'—'}</td></tr>`).join('');
  return `<div class="x-grid"><section class="panel"><div class="head"><h2>Частота чисел</h2><span class="tag">1–75</span></div>
    <div class="heat">${tiles}</div><p class="sub">Доля тиражей, в которых выпало число. Красным в шапке выделены первые пять ходов.</p>
    <div class="head x-gap"><h2>Длина розыгрыша</h2><span class="tag">В среднем ${n(stats.meanMoves)}</span></div>
    <div class="x-formats">${stats.lengths.map(a=>`<span>${a.value} ход. · ${n(a.hits)} тир.</span>`).join('')}</div>
    <p class="sub">Чем больше ходов, тем больше чисел успевает выпасть. Средняя теоретическая частота по выбранным тиражам — ${percent(stats.meanMoves/75)}.</p></section>
    <section class="panel accent" id="detail"><div class="head"><h2>Число ${v.value}</h2><span class="tag">${v.hits} из ${stats.count}</span></div>
    <p class="sub">${v.lastId?'Последний раз в тираже № '+v.lastId:'Нет появлений за период'}</p>
    ${metrics([['Частота',percent(v.rate)],['Средний ход',n(v.average)],['Пауза сейчас',pauses(v)],['Рекорд паузы',n(v.record)]])}
    <div class="x-summary"><div class="x-muted">В первых пяти ходах</div><div class="x-strong">${percent(v.early/sample.length)}</div><p class="sub">Теоретически — 6,67% за тираж.</p></div>
    <strong>Хотя бы раз за серию</strong><div class="x-strong">${percent(chance(moves/75,horizon))}</div><p class="sub">При ${moves} ходах, как в № ${d.id}, если длина всех следующих розыгрышей совпадёт. Тиражей — ${horizon}.</p></section></div>
    ${payoutGuide()}
    <section class="panel"><div class="head"><h2>Числа и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['hits','Частота'],['current','Пауза'],['early','Первые 5 ходов'],['value','По номеру']],sort)}</select></label></div>
    ${table(['Число','Выпало','Доля','До 5-го','Средний ход','Пауза','Рекорд','Последний №'],rows,'id="events"')}
    <p class="sub">Знак ≥ отмечает неполную паузу у начала периода или после пропуска. Рекорд учитывает только завершённые интервалы.</p></section>
    <section class="panel"><h2>Границы туров за период</h2>${table(['Последний №','Ходы I–IV','Рамка до хода','Тиражей','Шанс линии к концу'],stats.formats.map(f=>`<tr><td>${f.lastId}</td><td>${limits(f)}</td><td>${f.rounds?.[0]??'—'}</td><td>${n(f.count)}</td><td>${f.rounds?rate(lineProbability(f.rounds[4])):'—'}</td></tr>`).join(''))}
    <p class="sub">Учитываем первый выигравший тур. Средняя вероятность линии по длинам розыгрышей периода — ${rate(stats.meanLine)}.</p></section>`;
}
function forecastView(){
  if(!cached||cached.window!==windowSize){
    const args={window:windowSize};cached={window:windowSize,pred:forecast(sample,args),test:backtest(comparison(),args)};
  }
  const {pred,test}=cached,d=sample.at(-1),pick=pred[method],past=d.id+1!==nextId(),p=lineProbability(d.numbers.length);
  const rows=METHODS.map(m=>{
    const sc=test[m];
    return `<tr class="${m===method?'active':''}"><td><button class="link" data-method="${m}">${titles[m]}</button></td><td>${n(sc.hits)}</td><td>${percent(sc.rate)}</td><td>${n(sc.expected)}</td><td>${money(sc.cost)}</td><td>${money(sc.won)}</td><td>${money(sc.net)}</td><td>${n(sc.missing)}</td></tr>`;
  }).join('');
  return `<div class="x-grid balance"><section class="panel"><div class="head"><h2>${past?'Исторический расчёт':'Прогноз'} № ${ids({start:d.id+1,horizon})}</h2></div>
    <div class="x-flex"><label>Метод <select id="method">${choice(Object.entries(titles),method)}</select></label>
    <label>История <select id="window-size">${choice([10,20,30,50,100,200,500].map(v=>[v,countText(v)]),windowSize)}</select></label></div>
    ${pick?board(pick,[],'prediction'):`<p class="notice x-gap">Нужны ${countText(windowSize)} подряд. В конце периода доступно ${pred.available}.</p>`}
    <p class="sub">Это образец расположения чисел. В продаже готовые билеты. Сравните с ними поле или внесите свой билет.</p>
    <div class="x-flex"><button class="primary" id="save-prediction" ${past||!pick?'disabled':''}>Записать в журнал</button><button data-action="use" ${pick?'':'disabled'}>Проверить поле</button></div>
    ${past?'<p class="sub">Для записи выберите период, заканчивающийся последним тиражом.</p>':''}</section>
    <section class="panel accent"><div class="head"><h2>Хотя бы одна линия</h2><span class="tag">${d.numbers.length} ход.</span></div>
    <div class="x-strong">${rate(p)}</div><p class="sub">Вероятность для одного билета, если число ходов совпадёт с № ${d.id}.</p>
    ${d.rounds?table(['Тур','До хода','Первая линия'],d.rounds.slice(1).map((k,i)=>`<tr><td>${i+1}</td><td>${k}</td><td>${rate(lineProbability(k)-(i?lineProbability(d.rounds[i]):0))}</td></tr>`).join('')):''}
    <div class="x-summary"><strong>Рамка из 16 чисел</strong>
    <p class="x-note">${d.rounds?'К '+d.rounds[0]+'-му ходу — '+rate(frameProbability(d.rounds[0]))+'.':'Срок для рамки неизвестен.'} Для суперприза важно закрыть рамку раньше других участников. Это проверяет оператор.</p></div>
    <p class="sub">При одинаковой длине розыгрыша у всех допустимых полей равный шанс. Частота и паузы не повышают его.</p></section></div>
    <section class="panel"><div class="head"><h2>Линия хотя бы раз за серию</h2><span class="tag">Один билет за тираж</span></div>${horizons(p,horizon,rate)}</section>
    <section class="panel"><div class="head"><h2>Проверка по истории</h2><span id="test-count" class="tag" data-count="${test.tested}">${countText(test.tested)}</span></div>
    ${financeView()}
    <p class="sub">Перед каждым розыгрышем строим новое поле по ${windowSize} предыдущим тиражам без пропусков. Используем все ходы, границы туров и цену конкретного тиража при ×1.</p>
    ${table(['Метод','С линией','Доля','Ожидалось','Расход','Выплаты','Итог','Неизвестно'],rows,'id="backtest"')}
    ${missingNote(test[method])}
    <p class="sub">Для каждого столбца сравниваем числа из своего диапазона. Сверху ставим самые частые, самые редкие или дольше всего не выпадавшие. При равенстве первым идёт меньшее число.</p></section>`;
}
function saveForecast(){
  if(!cached?.pred.ready||sample.at(-1).id+1!==nextId())return;
  const row={numbers:cached.pred[method].slice(),method,window:windowSize,horizon,start:nextId(),created:Date.now()};
  if(journal.some(x=>x.start===row.start&&x.horizon===horizon&&x.method===method&&x.window===windowSize&&equal(x.numbers,row.numbers))){
    changeTab('log');message('Такой прогноз уже есть. Сохранили исходную дату.');return;
  }
  if(journal.length>=300){message('Журнал заполнен. Удалите ненужную запись.',true);return;}
  const next=[row,...journal];
  if(!persist('journal',next))return;
  journal=next;expanded=null;changeTab('log');message('Прогноз сохранён. Нажмите на номер для просмотра поля и результатов.');
}
function hitText(r){
  return (r.turn===null?(r.lineMove?'Линия, тур неизвестен':'Туры неизвестны'):r.turn?'Тур '+r.turn:'Без линии')+(r.frame?' · рамка, нужна сверка':'');
}
function logView(){
  const rows=journal.map((x,i)=>{
    const show=expanded===x;
    let tested=0,hits=0,skipped=0,details='';
    for(let id=x.start;id<x.start+x.horizon;id++){
      const d=index.get(id),early=d&&Date.parse(`${d.date}T${d.time}+03:00`)<=x.created;
      const r=d&&!early?outcome(d,x.numbers):null;
      if(r){tested++;hits+=Number(r.lineMove!==null);}
      else if(early||draws.at(-1)?.id>=id)skipped++;
      if(show){
        const label=!d?(draws.at(-1)?.id>=id?'Пропуск':'Ожидание'):early?'До записи':hitText(r);
        details+=`<tr><td>№ ${id}</td><td>${r?.lineMove??'—'}</td><td>${label}</td><td>${money(r?.amount)}</td></tr>`;
      }
    }
    return `<tr><td><button class="link" data-record="${i}" aria-expanded="${show}">${show?'▾':'▸'} ${ids(x)}</button><small class="quiet">${formatClock(x.created)}</small></td>
      <td>${titles[x.method]}<small class="quiet">${countText(x.window)}</small></td><td>${tested} из ${x.horizon}</td><td>${hits}</td>
      <td>${skipped?'Исключено '+skipped:tested===x.horizon?'Готово':'Ожидание'}</td>
      <td><button class="link" data-journal-set="${i}">Открыть поле</button></td><td><button class="link danger" data-delete="${i}">Удалить</button></td></tr>
      ${show?`<tr><td colspan="7">${board(x.numbers)}${table(['Тираж','Линия на ходу','Результат','За линию ×1'],details)}</td></tr>`:''}`;
  }).join('');
  return `<section class="panel"><div class="head"><h2>Журнал прогнозов</h2><span class="tag">${journal.length} из 300</span></div>
    ${rows?table(['Тиражи · МСК','Метод','Проверено','С линией','Статус','Билет',''],rows,'id="journal"'):'<p class="sub" id="journal">Здесь появятся сохранённые прогнозы.</p>'}
    <p class="sub">Для серии сохраняется одно поле. Учитываются только тиражи после записи. Пропущенные результаты проверяются при догрузке. Нажмите на номер тиража, чтобы увидеть подробности.</p></section>`;
}
function costView(){
  const price=finalPrice(),cost=quote(tickets,mult,series,price);
  return `<section class="panel" id="system-summary" data-cost="${cost.cost}"><div class="head"><h2>Стоимость серии</h2><span class="tag">${money(price)} за билет · № ${draws.at(-1).id}</span></div>
    <div class="x-flex">
    <label>Билетов в тираже <input type="number" min="1" max="100" id="ticket-count" value="${tickets}"></label>
    <label>Множитель <select id="multiplier">${choice(MULTIPLIERS.map(v=>[v,'×'+v]),mult)}</select></label>
    <label>Тиражей <select id="draw-count">${choice(opts([1,2,3,4,5,6,7]),series)}</select></label></div>
    <p class="x-gap">За тираж <strong>${money(cost.one)}</strong> · за серию <strong class="x-on">${money(cost.cost)}</strong></p>
    <p class="sub">Считаем по последней цене. Множитель меняет расходы и выплаты, вероятность линии у одного билета остаётся прежней.</p></section>`;
}
function setReview(){
  if(!validTicket(active))return `<h2>Проверка по архиву</h2><p class="x-note">Введите 24 разных числа от 1 до 75, сохраняя расположение на билете. Две диагонали и две линии через центр требуют по 4 числа, остальные линии — по 5.</p>
    <p class="x-note">По итогам проверки здесь появятся число тиражей с линией, результаты туров и сумма известных выплат.</p>`;
  const key=statKey+'|'+finance+'|'+active.join();
  if(matchedKey!==key){matchedStats=historical(comparison(),active);matchedKey=key;}
  const sc=matchedStats;
  return `<div class="head"><h2>Проверка по архиву</h2><span class="tag">${countText(sample.length)}</span></div>
    ${!typicalColumns(active)?'<p class="notice">Необычный порядок столбцов. Сверьте расположение чисел с напечатанным билетом.</p>':''}
    ${financeView()}
    ${metrics([['С линией',n(sc.hits)],['Доля',percent(sc.rate)],['Расход',money(sc.cost)],['Выплаты',money(sc.won)]])}
    <div class="x-summary">Итог при ×1 <strong class="x-strong">${money(sc.net)}</strong></div>
    ${missingNote(sc)}
    ${table(['Исход','Тиражей'],sc.distribution.map((v,i)=>`<tr><td>${i?'Тур '+i:'Без линии'}</td><td>${n(v)}</td></tr>`).join(''))}
    <p class="sub">Рамка в срок — ${n(sc.frames)}. Без подтверждённых границ — ${n(sc.unknownRounds)}.</p>
    <button class="link x-gap" data-action="hits">Смотреть тиражи с линией →</button>`;
}
function duplicate(v){return v!=null&&active.indexOf(v)!==active.lastIndexOf(v);}
function setsView(){
  const count=active.filter(v=>v!=null).length,ok=validTicket(active),saved=ok&&sets.some(t=>equal(t,active));
  const fields=active.map((v,i)=>{
    const {row,col}=positions[i];
    return (i===12?'<i class="center" aria-label="Свободный центр">★</i>':'')+`<input aria-label="Строка ${row+1}, столбец ${col+1}" class="${duplicate(v)||v!==null&&!range(v,1,75)?'error':''}" inputmode="numeric" maxlength="2" autocomplete="off" data-cell="${i}" value="${v??''}" placeholder="·">`;
  }).join('');
  const list=sets.map((t,i)=>`<tr><td>№ ${i+1}</td><td><button class="link" data-saved="${i}">${t.slice(0,5).join(' · ')} …</button></td><td><button class="link" data-saved="${i}">Открыть</button></td><td><button class="link danger" data-remove="${i}">Удалить</button></td></tr>`).join('');
  return `<div class="x-grid balance"><section class="panel">
    <div class="head"><h2>Мой билет</h2><span class="tag" id="pick-count" data-count="${count}">${count} из 24</span></div>
    <p class="sub">Перенесите числа по строкам слева направо. Центр оставьте свободным. В образце столбцы идут по диапазонам 1–15, 16–30, 31–45, 46–60 и 61–75.</p>
    <div class="x-board" id="entry">${fields}</div>
    <div class="x-flex"><button class="primary" data-action="save-set" ${!ok||saved?'disabled':''}>${saved?'Сохранено':'Сохранить'}</button>
    <button data-action="fill-sample">Пример билета</button><button class="link" data-action="clear-set">Очистить</button></div>
    <p class="sub" id="cell-note" role="status">${active.some(v=>duplicate(v)||v!==null&&!range(v,1,75))?'Проверьте выделенные числа. Нужны разные значения от 1 до 75.':''}</p>
    <details class="x-gap" id="paste-panel" ${pasteOpen?'open':''}><summary>Вставить 24 числа сразу</summary><p class="sub">Разделите числа пробелами или запятыми, пропустите центр.</p>
      <textarea class="x-paste" id="paste" maxlength="240" aria-label="24 числа по строкам">${escapeHtml(paste)}</textarea>
      <button class="outline x-gap" data-action="apply">Заполнить поле</button></details>
    </section><section class="panel accent" id="review">${setReview()}</section></div>
    ${costView()}<section class="panel"><div class="head"><h2>Сохранённые билеты</h2><span class="tag">${sets.length} из 100</span></div>
    <div id="saved-sets">${list?table(['Билет','Первая строка','',''],list):'<p class="sub">Сохраните заполненное поле для следующих проверок.</p>'}</div></section>`;
}
function resetQuery(){query='';roundFilter='';moveFilter=0;page=0;openId=null;}
function selectSet(ticket){active=ticket.slice();paste='';pasteOpen=false;resetQuery();changeTab('sets');}
function saveSet(){
  if(!validTicket(active)||sets.some(t=>equal(t,active)))return;
  if(sets.length>=100){message('Уже сохранено 100 билетов. Удалите ненужный билет.',true);return;}
  const next=[active.slice(),...sets];
  if(persist('sets',next)){sets=next;render();message('Билет сохранён.');}
}
function moveView(d){
  const valid=validTicket(active),seen=d.numbers.slice(0,step);
  const hits=new Set(valid?active:[]);
  const strip=d.numbers.map((v,i)=>`<span class="x-ball ${hits.has(v)&&i<step?'hit':''} ${d.rounds?.slice(1).includes(i+1)?'edge':''}" style="opacity:${i<step?1:.45}" title="Ход ${i+1}">${v}</span>`).join('');
  const r=valid?outcome(d,active):null;
  return `<div class="x-draw"><strong>Ход ${step} из ${d.numbers.length}</strong><div class="x-flex">
    <input type="range" min="1" max="${d.numbers.length}" value="${step}" class="x-moves" id="step" aria-label="Ход">
    <button class="link" data-action="last-step">Все ходы</button></div>
    <div class="x-strip">${strip}</div><p class="sub">Красный контур отмечает последний ход тура. Срок рамки — ${d.rounds?.[0]??'неизвестен'}.</p>
    ${valid?board(active,seen)+`<p>Итог тиража — ${hitText(r)}. Совпало ${r.matched} из 24. Первая линия на ходу ${r.lineMove??'—'}. Рамка на ходу ${r.frameMove??'—'}.</p><p class="sub">Жёлтые клетки выпали к выбранному ходу. Красные входят в закрытые линии.</p>`:'<p class="sub">Введите поле на вкладке «Мои билеты», чтобы проследить закрытие линий.</p>'}
    <p class="sub">Выплаты за линию при ×1 по турам I–IV — ${[1,2,3,4].map(i=>money(d.payouts?.[i]||null)).join(' · ')}. Прочерк означает отсутствие опубликованной суммы.</p></div>`;
}
function archiveView(){
  const ready=validTicket(active);
  const rows=[];
  for(let i=sample.length-1;i>=0;i--){
    const d=sample[i];
    if(query&&!String(d.id).includes(query.trim())||moveFilter&&moveFilter!==d.numbers.length)continue;
    const r=ready?outcome(d,active):null;
    if(ready&&roundFilter){
      if(roundFilter==='frame'?!r.frame:roundFilter==='hit'?!r.lineMove:String(r.turn)!==roundFilter)continue;
    }
    rows.push({d,r});
  }
  const pages=Math.max(1,Math.ceil(rows.length/30));page=Math.min(pages-1,Math.max(0,page));
  const body=rows.slice(page*30,page*30+30).map(({d,r})=>`<tr data-draw-id="${d.id}"><td><button class="link" data-draw="${d.id}" aria-expanded="${openId===d.id}">${openId===d.id?'▾':'▸'} № ${d.id}</button><small class="quiet">${pretty(d.date)} · ${d.time.slice(0,5)}</small></td>
    <td>${limits(d)}</td><td>${d.rounds?.[0]??'—'}</td><td>${money(d.price)}</td><td>${r?hitText(r):'—'}</td><td>${money(r?.amount)}</td></tr>
    ${openId===d.id?`<tr><td colspan="6" id="playback">${moveView(d)}</td></tr>`:''}`).join('');
  return `<section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag" id="search-count">${countText(rows.length)}</span></div>
    <div class="x-flex"><label>Тираж <input id="search" inputmode="numeric" maxlength="12" value="${escapeHtml(query)}" placeholder="Номер"></label>
    <label>Ходов <select id="length-filter">${choice([[0,'Все'],...stats.lengths.map(a=>[a.value,a.value])],moveFilter)}</select></label>
    <label>Мой билет <select id="round-filter" ${ready?'':'disabled'}>${choice([['','Все'],['hit','Есть линия'],['1','Тур 1'],['2','Тур 2'],['3','Тур 3'],['4','Тур 4'],['0','Без линии'],['frame','Рамка в срок']],roundFilter)}</select></label>
    <button class="link" data-action="clear-query">Сбросить</button></div>
    <p class="sub">Нажмите на номер для просмотра ходов. ${ready?'Результат рассчитан для открытого билета.':'Для проверки заполните поле на вкладке «Мои билеты».'}</p>
    ${table(['Тираж · МСК','Ходы I–IV','Рамка до','Билет','Результат','За линию ×1'],body,'id="archive-rows"')}
    ${!rows.length?'<p class="sub">По этим условиям тиражей нет.</p>':''}
    <div class="x-flex"><button data-page="-1" ${page?'':'disabled'}>Назад</button><span>${page+1} из ${pages}</span><button data-page="1" ${page+1<pages?'':'disabled'}>Далее</button></div></section>`;
}
function help(){
  return `<section class="panel x-note"><h2>Как проверить билет</h2>
    <h3>1. Перенесите числа</h3><p>В игре «Золотое кольцо от Русского лото» используются готовые билеты. Откройте «Мои билеты», введите 24 разных числа от 1 до 75 по строкам слева направо. В середине поля 5 × 5 пропустите звезду. Сохраните билет, чтобы вернуться к нему позже. Перемена местами даже двух чисел может изменить результат.</p>
    <h3>2. Откройте тираж</h3><p>На вкладке «Архив» нажмите на номер и перемещайте ползунок. На билете подсветятся выпавшие числа и закрытые линии. Нужна горизонталь, вертикаль или одна из двух диагоналей. Через центр идут четыре линии по четыре числа. В остальных восьми линиях по пять чисел.</p>
    <h3>3. Проверьте тур</h3><p>Учитывается только первая закрытая линия. В базовом описании четыре тура заканчиваются на ходах 5, 10, 25 и 35. Оператор может менять сроки. Для каждого тиража здесь используются фактические границы из архива. Отдельно проверяется рамка из 16 чисел по краю билета до 28-го хода по базовым правилам. Успеть в срок недостаточно для подтверждения суперприза, нужно закрыть рамку раньше других билетов.</p>
    <h3>4. Сравните с историей</h3><p>Итог по линиям рассчитан по фактической цене и опубликованным выплатам за билет без множителя. Если в категории нет опубликованной суммы, результат остаётся неизвестным. Для проверки на истории и своих билетов доступна отдельная модель с фиксированными призами за первые 135 тиражей. При наличии рамки в срок общий итог требует сверки. Официальное подтверждение выигрыша доступно у оператора.</p>
    <h3>5. Сохраните прогноз</h3><p>Для образца берём по пять чисел в диапазонах 1–15, 16–30, 46–60 и 61–75, а также четыре числа от 31 до 45. Частота для выбора учитывает все ходы. Длинные тиражи влияют на неё сильнее. Паузы ограничены выбранным окном. Для каждой исторической проверки берутся только предшествующие розыгрыши.</p>
    <p>В журнал записывается один пример поля на выбранную серию. Данные хранятся на компьютере. Моделирование не покупает билеты. Из независимых прошлых тиражей нельзя узнать следующий результат.</p>
    <p class="x-gap"><a href="https://www.stoloto.ru/goldenring/rules" target="_blank" rel="noopener noreferrer">Правила игры ↗</a> · <a href="https://www.lotonews.ru/draws/archive/goldenring" target="_blank" rel="noopener noreferrer">Результаты по тиражам ↗</a></p></section>`;
}
function updateEntry(el){
  const i=+el.dataset.cell;
  const raw=el.value.replace(/[^0-9]/g,'').slice(0,2);
  el.value=raw;active[i]=raw?Number(raw):null;
  const fields=[...document.querySelectorAll('[data-cell]')];
  let invalid=false;
  fields.forEach((f,j)=>{
    const bad=active[j]!==null&&(!range(active[j],1,75)||duplicate(active[j]));
    invalid=invalid||bad;f.classList.toggle('error',bad);f.setAttribute('aria-invalid',String(bad));
  });
  const count=active.filter(v=>v!==null).length;
  $('pick-count').textContent=count+' из 24';$('pick-count').dataset.count=count;
  $('cell-note').textContent=invalid?'Проверьте выделенные числа. Нужны разные значения от 1 до 75.':'';
  const save=document.querySelector('[data-action=save-set]'),saved=sets.some(t=>equal(t,active));
  save.disabled=invalid||count!==24||saved;save.textContent=saved?'Сохранено':'Сохранить';
  $('review').innerHTML=setReview();resetQuery();
  if(raw.length===2&&!invalid&&fields[i+1]){fields[i+1].focus();fields[i+1].select();}
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled||['refresh','theme'].includes(b.id))return;
  const k=b.dataset;
  if(k.tab)return changeTab(k.tab);
  message('');
  if(b.id==='save-prediction')return verifyForecast(saveForecast);
  if(k.num!==undefined)selected=+k.num;
  else if(k.event!==undefined){selected=+k.event;render();$('detail').scrollIntoView({block:'center'});return;}
  else if(k.method){method=k.method;window.scrollTo(0,0);}
  else if(k.saved!==undefined)return selectSet(sets[+k.saved]);
  else if(k.journalSet!==undefined)return selectSet(journal[+k.journalSet].numbers);
  else if(k.remove!==undefined){
    const next=sets.filter((_,i)=>i!==+k.remove);if(persist('sets',next))sets=next;
  }else if(k.delete!==undefined){
    const next=journal.filter((_,i)=>i!==+k.delete);if(persist('journal',next))journal=next;
  }else if(k.record!==undefined){const x=journal[+k.record];expanded=expanded===x?null:x;}
  else if(k.page){page+=+k.page;openId=null;window.scrollTo(0,0);}
  else if(k.draw){openId=openId===+k.draw?null:+k.draw;step=index.get(+k.draw).numbers.length;}
  else switch(k.action){
    case 'clear-set':return selectSet(empty());
    case 'fill-sample':return selectSet(sampleTicket());
    case 'save-set':return saveSet();
    case 'apply':{
      const items=paste.trim().split(/[\s,;|]+/);
      if(!items.every(v=>/^\d{1,2}$/.test(v))||!validTicket(items.map(Number))){
        message('Укажите 24 разных числа от 1 до 75. Центр пропустите.',true);$('paste').focus();return;
      }
      return selectSet(items.map(Number));
    }
    case 'hits':resetQuery();roundFilter='hit';return changeTab('archive');
    case 'use':return selectSet(cached.pred[method]);
    case 'clear-query':resetQuery();break;
    case 'last-step':step=index.get(openId).numbers.length;break;
    default:return;
  }
  render();
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.dataset.cell!==undefined)return updateEntry(el);
  if(el.id==='paste'){paste=el.value;pasteOpen=true;}
  if(el.id==='step'){
    step=+el.value;
    const tmp=document.createElement('div');tmp.innerHTML=moveView(index.get(openId));
    const prev=$('playback').firstElementChild,after=tmp.firstElementChild;
    prev.firstElementChild.textContent=after.firstElementChild.textContent;
    while(prev.children.length>2)prev.lastElementChild.remove();
    prev.append(...Array.from(after.children).slice(2));
  }
  if(el.id==='search'){
    const caret=el.selectionStart;query=el.value;page=0;openId=null;render();
    $('search').focus({preventScroll:true});$('search').setSelectionRange(caret,caret);
  }
});
document.addEventListener('change',e=>{
  const el=e.target,v=el.value;
  switch(el.id){
    case 'period':if(['ids','dates'].includes(v)&&draws.length)initRange(draws);page=0;break;
    case 'from':case 'to':page=0;break;
    case 'sort':sort=v;break;
    case 'method':method=v;break;
    case 'finance':finance=v;cached=null;matchedKey='';break;
    case 'window-size':windowSize=+v;break;
    case 'multiplier':mult=+v;break;
    case 'ticket-count':tickets=clamp(v,1,100);break;
    case 'draw-count':series=+v;break;
    case 'length-filter':moveFilter=+v;page=0;openId=null;break;
    case 'round-filter':roundFilter=v;page=0;openId=null;break;
    default:return;
  }
  render();
});
bindHorizon(()=>horizon,value=>{horizon=value;message('');render();});
const verifyForecast=startArchive('stolotoring',(rows,checked,changed)=>{
  if(!changed)return;
  draws=rows;index=new Map(rows.map(d=>[d.id,d]));statKey='';cached=null;
  render();
});
